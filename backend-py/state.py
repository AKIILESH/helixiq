from typing import TypedDict, List

class AgentState(TypedDict):
    run_id: str
    target: str
    mutation: str
    indication: str
    mechanisms: List[dict]
    synthesis_results: List[dict]
    toxicity_results: List[dict]
    regulatory_doc: str
