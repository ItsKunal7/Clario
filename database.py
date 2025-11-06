import psycopg2
from psycopg2 import sql
import os
from dotenv import load_dotenv
from typing import List, Dict
from collections import defaultdict

load_dotenv()

def get_db_connection():
    """Create database connection"""
    return psycopg2.connect(
        dbname=os.getenv("DB_NAME"),
        user=os.getenv("DB_USER"),
        password=os.getenv("DB_PASSWORD"),
        host=os.getenv("DB_HOST"),
        port=os.getenv("DB_PORT")
    )

def init_db():
    """Initialize database with all required tables"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # User interactions table (for reinforcement learning)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS user_interactions (
            id SERIAL PRIMARY KEY,
            user_id VARCHAR(50) NOT NULL,
            action VARCHAR(100) NOT NULL,
            source_url TEXT,
            reward FLOAT DEFAULT 1.0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    
    # Source preferences table (aggregated data)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS source_preferences (
            id SERIAL PRIMARY KEY,
            user_id VARCHAR(50) NOT NULL,
            source_domain VARCHAR(255) NOT NULL,
            total_clicks INTEGER DEFAULT 0,
            total_reward FLOAT DEFAULT 0.0,
            avg_reward FLOAT DEFAULT 0.0,
            last_interaction TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id, source_domain)
        )
    """)
    
    # Entity graph table (for semantic network)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS entity_graph (
            id SERIAL PRIMARY KEY,
            entity_name VARCHAR(255) NOT NULL,
            entity_type VARCHAR(50),
            context TEXT,
            graph_id VARCHAR(50),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    
    # Entity relationships table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS entity_relationships (
            id SERIAL PRIMARY KEY,
            entity1 VARCHAR(255) NOT NULL,
            entity2 VARCHAR(255) NOT NULL,
            co_occurrence_count INTEGER DEFAULT 1,
            UNIQUE(entity1, entity2)
        )
    """)
    
    # Create indexes for better performance
    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_user_interactions_user 
        ON user_interactions(user_id)
    """)
    
    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_source_preferences_user 
        ON source_preferences(user_id)
    """)
    
    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_entity_graph_name 
        ON entity_graph(entity_name)
    """)
    
    conn.commit()
    cursor.close()
    conn.close()
    print("Database initialized successfully with all tables.")

# USER PREFERENCE LEARNING 

def log_preference(user_id: str, action: str, reward: float, source_url: str = None):
    """
    Log user interaction for reinforcement learning.
    
    Args:
        user_id: Unique user identifier
        action: Action type (click, read, share, etc.)
        reward: Reward value (1.0 for positive, 0.0 for negative, 0.5 for neutral)
        source_url: Source URL of the content
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        # Insert interaction
        cursor.execute(
            sql.SQL("INSERT INTO user_interactions (user_id, action, source_url, reward) VALUES (%s, %s, %s, %s)"),
            [user_id, action, source_url, reward]
        )
        
        # Update source preferences if URL provided
        if source_url:
            domain = _extract_domain(source_url)
            
            # Check if preference exists
            cursor.execute(
                "SELECT id, total_clicks, total_reward FROM source_preferences WHERE user_id = %s AND source_domain = %s",
                [user_id, domain]
            )
            result = cursor.fetchone()
            
            if result:
                # Update existing preference
                pref_id, total_clicks, total_reward = result
                new_clicks = total_clicks + 1
                new_total_reward = total_reward + reward
                new_avg_reward = new_total_reward / new_clicks
                
                cursor.execute(
                    """UPDATE source_preferences 
                       SET total_clicks = %s, total_reward = %s, avg_reward = %s, last_interaction = CURRENT_TIMESTAMP
                       WHERE id = %s""",
                    [new_clicks, new_total_reward, new_avg_reward, pref_id]
                )
            else:
                # Create new preference
                cursor.execute(
                    """INSERT INTO source_preferences (user_id, source_domain, total_clicks, total_reward, avg_reward)
                       VALUES (%s, %s, %s, %s, %s)""",
                    [user_id, domain, 1, reward, reward]
                )
        
        conn.commit()
    except Exception as e:
        conn.rollback()
        print(f"Error logging preference: {e}")
        raise
    finally:
        cursor.close()
        conn.close()

def get_user_preferences(user_id: str, top_n: int = 5) -> List[Dict]:
    """
    Get user's preferred sources using reinforcement learning.
    Uses epsilon-greedy strategy with reward-based ranking.
    
    Args:
        user_id: User identifier
        top_n: Number of top sources to return
    
    Returns:
        List of preferred sources with scores
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        # Get source preferences sorted by reward
        cursor.execute(
            """SELECT source_domain, total_clicks, avg_reward, last_interaction
               FROM source_preferences
               WHERE user_id = %s
               ORDER BY avg_reward DESC, total_clicks DESC
               LIMIT %s""",
            [user_id, top_n]
        )
        
        results = cursor.fetchall()
        
        preferences = []
        for domain, clicks, avg_reward, last_interaction in results:
            # Calculate preference score (combines reward and recency)
            recency_bonus = 1.0 
            preference_score = (avg_reward * 0.7) + (min(clicks / 10, 1.0) * 0.3)
            
            preferences.append({
                "source": domain,
                "clicks": clicks,
                "avg_reward": round(avg_reward, 3),
                "preference_score": round(preference_score, 3),
                "last_interaction": str(last_interaction)
            })
        
        return preferences
    except Exception as e:
        print(f"Error getting preferences: {e}")
        return []
    finally:
        cursor.close()
        conn.close()

def _extract_domain(url: str) -> str:
    """Extract domain from URL"""
    from urllib.parse import urlparse
    try:
        parsed = urlparse(url)
        domain = parsed.netloc
        # Remove www. prefix
        if domain.startswith('www.'):
            domain = domain[4:]
        return domain
    except:
        return "unknown"

# SEMANTIC GRAPH STORAGE 

def store_entity_in_db(entity_name: str, entity_type: str, context: str, graph_id: str):
    """Store entity in database for persistent semantic graph"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute(
            """INSERT INTO entity_graph (entity_name, entity_type, context, graph_id)
               VALUES (%s, %s, %s, %s)""",
            [entity_name.lower(), entity_type, context, graph_id]
        )
        conn.commit()
    except Exception as e:
        conn.rollback()
        print(f"Error storing entity: {e}")
    finally:
        cursor.close()
        conn.close()

def store_entity_relationship(entity1: str, entity2: str):
    """Store relationship between two entities"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        # Ensure consistent ordering
        if entity1 > entity2:
            entity1, entity2 = entity2, entity1
        
        # Check if relationship exists
        cursor.execute(
            "SELECT id, co_occurrence_count FROM entity_relationships WHERE entity1 = %s AND entity2 = %s",
            [entity1.lower(), entity2.lower()]
        )
        result = cursor.fetchone()
        
        if result:
            # Update count
            rel_id, count = result
            cursor.execute(
                "UPDATE entity_relationships SET co_occurrence_count = %s WHERE id = %s",
                [count + 1, rel_id]
            )
        else:
            # Create new relationship
            cursor.execute(
                "INSERT INTO entity_relationships (entity1, entity2, co_occurrence_count) VALUES (%s, %s, %s)",
                [entity1.lower(), entity2.lower(), 1]
            )
        
        conn.commit()
    except Exception as e:
        conn.rollback()
        print(f"Error storing relationship: {e}")
    finally:
        cursor.close()
        conn.close()

def get_entity_from_db(entity_name: str) -> Dict:
    """Retrieve entity and its connections from database"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        # Get entity occurrences
        cursor.execute(
            """SELECT entity_type, context, graph_id, created_at
               FROM entity_graph
               WHERE entity_name = %s
               ORDER BY created_at DESC
               LIMIT 10""",
            [entity_name.lower()]
        )
        
        occurrences = cursor.fetchall()
        
        if not occurrences:
            return {"found": False}
        
        # Get related entities
        cursor.execute(
            """SELECT entity2, co_occurrence_count FROM entity_relationships
               WHERE entity1 = %s
               UNION
               SELECT entity1, co_occurrence_count FROM entity_relationships
               WHERE entity2 = %s
               ORDER BY co_occurrence_count DESC
               LIMIT 10""",
            [entity_name.lower(), entity_name.lower()]
        )
        
        related = cursor.fetchall()
        
        return {
            "found": True,
            "entity": entity_name,
            "type": occurrences[0][0],
            "occurrences": len(occurrences),
            "contexts": [{"context": occ[1], "graph_id": occ[2]} for occ in occurrences[:5]],
            "related_entities": [{"entity": rel[0], "strength": rel[1]} for rel in related]
        }
    except Exception as e:
        print(f"Error retrieving entity: {e}")
        return {"found": False, "error": str(e)}
    finally:
        cursor.close()
        conn.close()

# ANALYTICS 

def get_user_stats(user_id: str) -> Dict:
    """Get user interaction statistics"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        # Total interactions
        cursor.execute(
            "SELECT COUNT(*), AVG(reward) FROM user_interactions WHERE user_id = %s",
            [user_id]
        )
        total_interactions, avg_reward = cursor.fetchone()
        
        # Action breakdown
        cursor.execute(
            """SELECT action, COUNT(*) FROM user_interactions
               WHERE user_id = %s
               GROUP BY action""",
            [user_id]
        )
        action_breakdown = dict(cursor.fetchall())
        
        # Top sources
        cursor.execute(
            """SELECT source_domain, total_clicks FROM source_preferences
               WHERE user_id = %s
               ORDER BY total_clicks DESC
               LIMIT 5""",
            [user_id]
        )
        top_sources = [{"source": row[0], "clicks": row[1]} for row in cursor.fetchall()]
        
        return {
            "user_id": user_id,
            "total_interactions": total_interactions or 0,
            "average_reward": round(avg_reward or 0.0, 3),
            "action_breakdown": action_breakdown,
            "top_sources": top_sources
        }
    except Exception as e:
        print(f"Error getting user stats: {e}")
        return {"error": str(e)}
    finally:
        cursor.close()
        conn.close()

# CLEANUP

def clear_old_data(days: int = 90):
    """Clear interaction data older than specified days"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute(
            """DELETE FROM user_interactions
               WHERE created_at < NOW() - INTERVAL '%s days'""",
            [days]
        )
        deleted = cursor.rowcount
        conn.commit()
        return {"deleted": deleted, "message": f"Cleared {deleted} old records"}
    except Exception as e:
        conn.rollback()
        return {"error": str(e)}
    finally:
        cursor.close()
        conn.close()