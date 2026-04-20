from langchain_core.tools import tool
from db.weaviate_client import get_weaviate_client

@tool
def pubmed_search(query: str, n: int = 15) -> str:
    """
    Search stored PubMed-like abstracts from Weaviate.
    Uses metadata filtering (no embeddings required).
    """
    client = get_weaviate_client()
    
    try:
        if not client.is_ready():
            client.connect()
            
        collection = client.collections.get("Paper")

        import weaviate.classes.query as wq
        
        # 🔥 TEMP FIX: filter-based retrieval instead of vector search
        response = collection.query.fetch_objects(
            filters=wq.Filter.by_property("target").equal("COX-2"),
            limit=n
        )

        results = []
        for obj in response.objects:
            text = obj.properties.get("text", "")
            target = obj.properties.get("target", "")
            mechanism = obj.properties.get("mechanism", "")
            
            results.append(
                f"Target: {target}\n"
                f"Mechanism: {mechanism}\n"
                f"Abstract: {text}"
            )

        if not results:
            return "No matching abstracts found in database."

        return "\n\n---\n\n".join(results)

    except Exception as e:
        return f"Error querying Weaviate: {str(e)}"
    
    finally:
        client.close()