import requests
import json
from typing import Dict

BASE = "http://127.0.0.1:8000"

def print_response(test_name: str, response):
    """Pretty print test results"""
    print(f"\n{'='*60}")
    print(f"TEST: {test_name}")
    print(f"{'='*60}")
    print(f"Status Code: {response.status_code}")
    if response.status_code == 200:
        print(json.dumps(response.json(), indent=2))
    else:
        print(f"Error: {response.text}")
    print()

print("\n" + "="*70)
print("FEATURE 1: ON-DEMAND SUMMARIZATION (Extractive/Abstractive, Length Options)")
print("="*70)

# Test abstractive summarization - short
test_text = """
Artificial intelligence (AI) is intelligence demonstrated by machines, in contrast to the 
natural intelligence displayed by humans and animals. Leading AI textbooks define the field 
as the study of "intelligent agents": any device that perceives its environment and takes 
actions that maximize its chance of successfully achieving its goals. Colloquially, the term 
"artificial intelligence" is often used to describe machines (or computers) that mimic 
"cognitive" functions that humans associate with the human mind, such as "learning" and 
"problem solving". As machines become increasingly capable, tasks considered to require 
"intelligence" are often removed from the definition of AI, a phenomenon known as the AI effect.
"""

print_response(
    "1.1 - Abstractive Summarization (Short)",
    requests.post(f"{BASE}/summarize_text", json={
        "text": test_text,
        "length": "short",
        "method": "abstractive"
    })
)

print_response(
    "1.2 - Abstractive Summarization (Medium)",
    requests.post(f"{BASE}/summarize_text", json={
        "text": test_text,
        "length": "medium",
        "method": "abstractive"
    })
)

print_response(
    "1.3 - Extractive Summarization (Full)",
    requests.post(f"{BASE}/summarize_text", json={
        "text": test_text,
        "length": "full",
        "method": "extractive"
    })
)

print_response(
    "1.4 - Summarize from URL",
    requests.post(f"{BASE}/summarize_url", json={
        "url": "https://en.wikipedia.org/wiki/Artificial_intelligence",
        "length": "medium",
        "method": "abstractive"
    })
)

print("\n" + "="*70)
print("FEATURE 2: MULTI-LANGUAGE SUMMARIZATION")
print("="*70)

print_response(
    "2.1 - English Summarization",
    requests.post(f"{BASE}/summarize_multilingual", json={
        "text": test_text,
        "target_language": "en"
    })
)

spanish_text = """
La inteligencia artificial es la inteligencia demostrada por máquinas, en contraste con 
la inteligencia natural mostrada por humanos y animales. Los libros de texto líderes en IA 
definen el campo como el estudio de agentes inteligentes.
"""

print_response(
    "2.2 - Spanish Summarization",
    requests.post(f"{BASE}/summarize_multilingual", json={
        "text": spanish_text,
        "target_language": "es"
    })
)

print("\n" + "="*70)
print("FEATURE 3: BIAS & FACT CHECKING (Percentage-based)")
print("="*70)

biased_text = """
This is obviously the best solution ever created. Everyone knows that this approach is 
clearly superior to all alternatives. It's undeniable that anyone who disagrees is wrong.
The results are absolutely perfect and without any doubt the most incredible achievement.
"""

factual_text = """
The study included 500 participants over a period of 6 months. Results showed a 23% 
improvement in the treatment group compared to the control group. The findings were 
peer-reviewed and published in a scientific journal.
"""

print_response(
    "3.1 - High Bias Text",
    requests.post(f"{BASE}/check_bias", json={"text": biased_text})
)

print_response(
    "3.2 - Factual Text",
    requests.post(f"{BASE}/check_bias", json={"text": factual_text})
)

print("\n" + "="*70)
print("FEATURE 4: ENTITY EXTRACTION & SEMANTIC NETWORK GRAPH")
print("="*70)

entity_text = """
Barack Obama was the 44th president of the United States. He served from 2009 to 2017 
and was succeeded by Donald Trump. Obama was born in Hawaii and previously worked as a 
senator from Illinois. Michelle Obama served as First Lady during his presidency.
"""

extract_response = requests.post(f"{BASE}/extract_entities", json={"text": entity_text})
print_response("4.1 - Extract Entities & Store in Graph", extract_response)

if extract_response.status_code == 200:
    print_response(
        "4.2 - Get Entity Connections (Barack Obama)",
        requests.get(f"{BASE}/entity_connections/Barack Obama")
    )

print("\n" + "="*70)
print("FEATURE 5: AUTO-CITATION GENERATOR (APA/MLA/Chicago)")
print("="*70)

test_url = "https://www.nature.com/articles/s41586-023-06747-5"

print_response(
    "5.1 - APA Citation",
    requests.post(f"{BASE}/generate_citation", json={
        "url": test_url,
        "style": "APA",
        "author": "Smith, J.",
        "title": "Machine Learning Advances",
        "date": "2024-01-15"
    })
)

print_response(
    "5.2 - MLA Citation",
    requests.post(f"{BASE}/generate_citation", json={
        "url": test_url,
        "style": "MLA",
        "author": "Smith, John",
        "title": "Machine Learning Advances",
        "date": "2024-01-15"
    })
)

print_response(
    "5.3 - Chicago Citation",
    requests.post(f"{BASE}/generate_citation", json={
        "url": test_url,
        "style": "Chicago",
        "author": "John Smith",
        "title": "Machine Learning Advances",
        "date": "2024-01-15"
    })
)
print("\n" + "="*70)
print("FEATURE 6: ARTICLE UPDATE DETECTION")
print("="*70)

print_response(
    "6.1 - Check Article Updates",
    requests.post(f"{BASE}/check_updates", json={
        "url": "https://www.bbc.com/news"
    })
)

print("\n" + "="*70)
print("FEATURE 7: SHARE SUMMARY TO APPS/SITES")
print("="*70)

summary_to_share = "AI breakthrough: New model achieves 95% accuracy in medical diagnosis."

print_response(
    "7.1 - Share to Clipboard",
    requests.post(f"{BASE}/share_summary", json={
        "summary": summary_to_share,
        "platform": "clipboard"
    })
)

print_response(
    "7.2 - Share to WhatsApp",
    requests.post(f"{BASE}/share_summary", json={
        "summary": summary_to_share,
        "platform": "whatsapp",
        "recipient": "1234567890"
    })
)

print_response(
    "7.3 - Share to Email",
    requests.post(f"{BASE}/share_summary", json={
        "summary": summary_to_share,
        "platform": "email",
        "recipient": "user@example.com"
    })
)

print_response(
    "7.4 - Share to Twitter",
    requests.post(f"{BASE}/share_summary", json={
        "summary": summary_to_share,
        "platform": "twitter"
    })
)

print_response(
    "7.5 - Share to Facebook",
    requests.post(f"{BASE}/share_summary", json={
        "summary": summary_to_share,
        "platform": "facebook"
    })
)

print("\n" + "="*70)
print("FEATURE 8: USER PREFERENCE ADAPTATION (Reinforcement Learning)")
print("="*70)

# Simulate user interactions
user_id = "test_user_123"

print_response(
    "8.1 - Log Click on BBC (Positive)",
    requests.post(f"{BASE}/log_click", json={
        "user_id": user_id,
        "action": "click",
        "source_url": "https://www.bbc.com/news/article",
        "reward": 1
    })
)

print_response(
    "8.2 - Log Read on CNN (Positive)",
    requests.post(f"{BASE}/log_click", json={
        "user_id": user_id,
        "action": "read",
        "source_url": "https://www.cnn.com/article",
        "reward": 1
    })
)

print_response(
    "8.3 - Log Click on Random Site (Low Reward)",
    requests.post(f"{BASE}/log_click", json={
        "user_id": user_id,
        "action": "click",
        "source_url": "https://random-blog.com/post",
        "reward": 0.3
    })
)

# Add multiple interactions to BBC
for i in range(5):
    requests.post(f"{BASE}/log_click", json={
        "user_id": user_id,
        "action": "read",
        "source_url": f"https://www.bbc.com/news/article-{i}",
        "reward": 1
    })

print_response(
    "8.4 - Get User Preferences (Should Prioritize BBC)",
    requests.post(f"{BASE}/get_preferences", json={
        "user_id": user_id,
        "top_n": 5
    })
)

print("\n" + "="*70)
print("FEATURE 9: SENTIMENT DETECTION")
print("="*70)

print_response(
    "9.1 - Positive Sentiment",
    requests.post(f"{BASE}/detect_sentiment", json={
        "text": "I absolutely love this new technology! It's amazing and revolutionary."
    })
)

print_response(
    "9.2 - Negative Sentiment",
    requests.post(f"{BASE}/detect_sentiment", json={
        "text": "This is terrible and disappointing. I hate how it works."
    })
)

print_response(
    "9.3 - Neutral Sentiment",
    requests.post(f"{BASE}/detect_sentiment", json={
        "text": "The system operates according to the specifications provided."
    })
)

# HEALTH CHECK 
print("\n" + "="*70)
print("SYSTEM HEALTH CHECK")
print("="*70)

print_response(
    "Health Check",
    requests.get(f"{BASE}/health")
)

print_response(
    "Root Endpoint",
    requests.get(f"{BASE}/")
)

print("\n" + "="*70)
print("ALL TESTS COMPLETED!")
print("="*70)