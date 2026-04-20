import weaviate
import os

def get_weaviate_client():
    url = os.getenv("WEAVIATE_URL", "http://localhost:8090")
    api_key = os.getenv("WEAVIATE_API_KEY")
    
    if api_key:
        auth = weaviate.auth.AuthApiKey(api_key)
        client = weaviate.connect_to_weaviate_cloud(
            cluster_url=url, 
            auth_credentials=auth
        )
    else:
        # Fallback to local if no API key provided
        host = url.split("://")[-1].split(":")[0]
        port = int(url.split(":")[-1]) if ":" in url.split("://")[-1] else 80
        client = weaviate.connect_to_local(host=host, port=port)
        
    return client
