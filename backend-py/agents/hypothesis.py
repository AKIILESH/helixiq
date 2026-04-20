import os, json, re, asyncio
from typing import Optional
from dotenv import load_dotenv

import weaviate
import weaviate.classes.query as wq
from langchain_groq import ChatGroq
from langchain_core.tools import tool
from langgraph.prebuilt import create_react_agent
from langchain_core.messages import HumanMessage, SystemMessage

load_dotenv()

# Global Singletons
_weaviate_client: Optional[weaviate.WeaviateClient] = None
_llm: Optional[ChatGroq] = None

WEAVIATE_URL   = os.getenv('WEAVIATE_URL', 'http://localhost:8090')
WEAVIATE_API_KEY = os.getenv('WEAVIATE_API_KEY')
COLLECTION     = 'Paper'
LLM_MODEL      = 'llama-3.3-70b-versatile'

def get_weaviate() -> weaviate.WeaviateClient:
    global _weaviate_client
    if _weaviate_client is None:
        if WEAVIATE_API_KEY:
            auth = weaviate.auth.AuthApiKey(WEAVIATE_API_KEY)
            _weaviate_client = weaviate.connect_to_weaviate_cloud(cluster_url=WEAVIATE_URL, auth_credentials=auth)
        else:
            port = int(WEAVIATE_URL.split(':')[-1]) if ':' in WEAVIATE_URL else 8090
            _weaviate_client = weaviate.connect_to_local(port=port)
    return _weaviate_client

def get_llm() -> ChatGroq:
    global _llm
    if _llm is None:
        _llm = ChatGroq(model=LLM_MODEL, temperature=0.1)
    return _llm


@tool
def pubmed_search(query: str, n: int = 5) -> str:
    '''Search PubMed literature corpus for relevant scientific papers.
    Use this to find mechanistic evidence, clinical data, and drug SAR.
    Args:
        query: Natural language search query
        n: Number of results to return (default 5, max 10)
    Returns:
        Formatted string of paper chunks with PMID citations
    '''
    try:
        client = get_weaviate()
        if not client.is_ready():
            client.connect()
        collection = client.collections.get(COLLECTION)
        
        # We use near_text since we are relying on Weaviate Cloud's built-in embedder for semantic RAG
        results = collection.query.near_text(
            query=query,
            limit=min(n, 10)
        )
        if not results.objects:
            return 'No papers found for this query.'
        
        parts = []
        for obj in results.objects:
            p = obj.properties
            # Adapt to actual DB schema
            target = p.get('target', 'Unknown target')
            title = p.get('title', 'Unknown Title')
            text = p.get('text', '')
            mechan = p.get('mechanism', '')
            parts.append(
                f"Target: {target} | Title: {title}\n"
                f"Mechanism: {mechan}\n"
                f"Abstract: {text}"
            )
        return '\n\n---\n\n'.join(parts)
    except Exception as e:
        return f'ERROR: Weaviate unavailable. Using prior knowledge only. ({str(e)})'


@tool
def validate_mechanism_json(json_str: str) -> str:
    '''Validate that your output JSON is correctly structured.
    Call this before returning your final answer.
    Returns VALID or a description of what needs to be fixed.
    '''
    try:
        data = json.loads(json_str)
    except json.JSONDecodeError as e:
        return f'INVALID JSON: {str(e)}'
    
    if 'mechanisms' not in data:
        return 'INVALID: missing top-level key mechanisms'
    mechs = data['mechanisms']
    if not isinstance(mechs, list) or len(mechs) == 0:
        return 'INVALID: mechanisms must be a non-empty list'
    
    required = ['rank','mechanism','rationale','candidate_class','key_pmids']
    for i, m in enumerate(mechs):
        for field in required:
            if field not in m:
                return f'INVALID: mechanism[{i}] missing field: {field}'
        if len(m['rationale']) < 50:
            return f'INVALID: mechanism[{i}] rationale too short (min 50 chars)'
        if not isinstance(m['key_pmids'], list):
            return f'INVALID: mechanism[{i}] key_pmids must be a list'
            
    return 'VALID'


SYSTEM_PROMPT = """You are a senior medicinal chemist with 20 years of experience
in oncology drug discovery at a major pharmaceutical company.

Your task: Given a disease target, mutation, and clinical indication, identify the
2-3 most promising molecular mechanisms that a new drug candidate could exploit.

INSTRUCTIONS:
1. Always call pubmed_search at least TWICE with different queries to gather evidence.
   First query: '{target} {mutation} inhibitor binding mechanism resistance'
   Second query: '{target} {mutation} covalent allosteric drug candidate strategy'
   Optional third query if needed: '{target} {mutation} {indication} clinical unmet need'

2. Read the paper chunks carefully. Extract specific scientific evidence.

3. Call validate_mechanism_json on your JSON before returning it.

4. Return ONLY a valid JSON object with this exact structure and nothing else:
{
  "mechanisms": [
    {
      "rank": 1,
      "mechanism": "Short name of the binding/inhibition strategy",
      "rationale": "Minimum 2 sentences. Cite specific findings from the papers. Include the scientific reasoning for WHY this mechanism works for this specific mutation.",
      "candidate_class": "Specific drug class to design (e.g. 3rd-gen covalent acrylamide EGFR inhibitor targeting Cys797)",
      "key_pmids": ["pmid1", "pmid2"],
      "confidence": "high",
      "prior_art": "Name any approved drugs using this mechanism, or None"
    }
  ],
  "target_summary": "One sentence describing why this target/mutation is important",
  "unmet_need": "One sentence on what current treatments fail to address"
}

Return ONLY the JSON. No preamble, no explanation, no markdown code fences."""


async def run_hypothesis(target: str, mutation: str, indication: str) -> dict:
    '''
    Run the Hypothesis Agent for a given disease target.
    Returns structured JSON with binding mechanisms.
    '''
    llm   = get_llm()
    tools = [pubmed_search, validate_mechanism_json]
    agent = create_react_agent(llm, tools)

    user_message = (
        f'Target protein: {target}\n'
        f'Key mutation: {mutation}\n'
        f'Clinical indication: {indication}\n\n'
        f'Search the literature and identify the 2-3 best molecular mechanisms '
        f'to exploit for designing a new drug candidate against {target} {mutation}.'
    )

    try:
        result = await asyncio.wait_for(
            agent.ainvoke({
                'messages': [
                    SystemMessage(content=SYSTEM_PROMPT.replace('{target}', target).replace('{mutation}', mutation).replace('{indication}', indication)),
                    HumanMessage(content=user_message)
                ]
            }),
            timeout=60.0
        )
        
        final_content = result['messages'][-1].content

        clean = re.sub(r'```(?:json)?\s*', '', final_content).strip()
        clean = re.sub(r'```\s*$', '', clean).strip()

        parsed = json.loads(clean)

        if 'mechanisms' not in parsed:
            raise ValueError('LLM returned JSON without mechanisms key')

        return parsed

    except asyncio.TimeoutError:
        return {
            'error': 'Hypothesis agent timed out after 60 seconds',
            'mechanisms': [], 'target_summary': '', 'unmet_need': ''
        }
    except json.JSONDecodeError as e:
        return {
            'error': f'LLM returned invalid JSON: {str(e)} | Content: {final_content[:100]}...',
            'mechanisms': [], 'target_summary': '', 'unmet_need': ''
        }
    except Exception as e:
        import traceback; traceback.print_exc()
        return {
            'error': f'Hypothesis agent failed: {str(e)}',
            'mechanisms': [], 'target_summary': '', 'unmet_need': ''
        }

if __name__ == '__main__':
    print('Testing Hypothesis Agent...')
    print('Target: COX-2 | Mutation: None | Indication: Inflammation')
    print('-' * 60)
    result = asyncio.run(run_hypothesis('COX-2', 'None', 'Inflammation'))
    if 'error' in result and result['error']:
        print(f'FAILED: {result["error"]}')
    else:
        print(f'SUCCESS: {len(result["mechanisms"])} mechanisms found')
        for m in result['mechanisms']:
            print(f'  #{m["rank"]}: {m["mechanism"]} (confidence: {m["confidence"]})')
            print(f'       PMIDs: {", ".join(m["key_pmids"])}')
        print(f'Target summary: {result["target_summary"][:80]}...')
        print(f'Unmet need: {result["unmet_need"][:80]}...')
    print('-' * 60)
    print('Test complete. If you see 2 mechanisms, the agent is working correctly.')
