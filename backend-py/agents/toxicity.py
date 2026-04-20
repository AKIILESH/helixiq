import os, json, asyncio
from typing import Optional
from dotenv import load_dotenv

from admet_ai import ADMETModel

from langchain_groq import ChatGroq
from langchain_core.tools import tool
from langgraph.prebuilt import create_react_agent
from langchain_core.messages import HumanMessage, SystemMessage

load_dotenv()

LLM_MODEL = 'llama-3.3-70b-versatile'

_admet_model: Optional[ADMETModel] = None

def get_admet_model() -> ADMETModel:
    global _admet_model
    if _admet_model is None:
        _admet_model = ADMETModel()
    return _admet_model


@tool
def predict_admet(molecules_json: str) -> str:
    '''Predict ADMET properties for a list of drug candidate molecules.
    Uses admet-ai graph neural network trained on Tox21 and ChEMBL.
    Args:
        molecules_json: JSON array of molecule objects (from synthesis agent)
    Returns:
        JSON array of molecule objects with admet profile added to each
    '''
    try:
        molecules = json.loads(molecules_json)
    except Exception:
        return '[]'

    model = get_admet_model()

    try:
        smiles_list = [m['smiles'] for m in molecules]
        preds = model.predict(smiles_list)
        
        cols = preds.columns.tolist()
        
        def _get_val(row, key_primary, key_fallback):
            if key_primary in cols:
                return float(row[key_primary])
            if key_fallback in cols:
                return float(row[key_fallback])
            return -1.0

        for i, m in enumerate(molecules):
            row = preds.iloc[i]
            m['admet'] = {
                'caco2': _get_val(row, 'Caco2_Wang', 'Caco2'),
                'bbb': _get_val(row, 'BBB_Martini', 'BBB_Adenot'),
                'cyp3a4': _get_val(row, 'CYP3A4_Substrate_CarbonMangels', 'CYP3A4_Substrate'),
                'herg': _get_val(row, 'hERG', 'hERG_Karim'),
                'ames': _get_val(row, 'AMES', 'AMES'),
                'hepatotox': _get_val(row, 'DILI', 'DILI'),
                'prediction_failed': False
            }
    except Exception as e:
        for m in molecules:
            m['admet'] = {
                'caco2': -1.0, 'bbb': -1.0, 'cyp3a4': -1.0,
                'herg': -1.0, 'ames': -1.0, 'hepatotox': -1.0,
                'prediction_failed': True
            }

    return json.dumps(molecules)


@tool
def apply_safety_filters(molecules_json: str) -> str:
    '''Apply safety thresholds and label each molecule ADVANCE or ELIMINATE.
    Rules: hERG < 0.50, AMES < 0.50 are mandatory.
    Args:
        molecules_json: JSON array from predict_admet
    Returns:
        JSON array of molecules with verdict, verdict_reason, and safety_flags.
    '''
    try:
        molecules = json.loads(molecules_json)
    except Exception:
        return '[]'

    for mol in molecules:
        admet = mol.get('admet', {})
        if admet.get('prediction_failed'):
            mol['verdict'] = 'ELIMINATE'
            mol['verdict_reason'] = 'ADMET prediction model failed.'
            mol['safety_flags'] = ['Prediction Failed']
            mol['overall_safe'] = False
            continue

        flags = []
        if admet.get('herg', 0) >= 0.50:
            flags.append(f"hERG cardiotoxicity (cardiac arrhythmia risk): {admet.get('herg'):.2f} (threshold 0.50)")
        if admet.get('ames', 0) >= 0.50:
            flags.append(f"AMES mutagenicity (DNA damage / carcinogenicity risk): {admet.get('ames'):.2f} (threshold 0.50)")

        if flags:
            mol['verdict'] = 'ELIMINATE'
            mol['verdict_reason'] = 'Eliminated due to: ' + '; '.join(flags)
            mol['safety_flags'] = flags
            mol['overall_safe'] = False
        else:
            mol['verdict'] = 'ADVANCE'
            mol['verdict_reason'] = (
                f"All ADMET safety thresholds passed. hERG {admet.get('herg'):.2f} (safe < 0.50). "
                f"AMES {admet.get('ames'):.2f} (non-mutagenic)."
            )
            mol['safety_flags'] = []
            mol['overall_safe'] = True

    return json.dumps(molecules)


SYSTEM_PROMPT = """You are a pharmaceutical safety scientist specialising in
preclinical ADMET prediction and regulatory toxicology.

Your task: Given a list of drug candidate molecules from the synthesis agent,
predict their ADMET profiles and determine which are safe to advance.

INSTRUCTIONS:
1. Call predict_admet with the full molecules JSON to get ADMET profiles.

2. Call apply_safety_filters with the ADMET-annotated molecules to get verdicts.

3. Return a JSON object with this exact structure:
{
  "assessed_molecules": [{"id":"..."}], 
  "advanced": [{"id":"..."}],
  "eliminated": [],
  "summary": {
    "total_assessed": 0,
    "total_advanced": 0,
    "total_eliminated": 0,
    "key_finding": "<one sentence describing the most important safety finding>"
  }
}

IMPORTANT: The assessed_molecules list must preserve ALL molecules (both ADVANCE
and ELIMINATE) so the frontend can display the full comparison.
Return ONLY valid JSON. No prose outside the JSON."""

async def run_toxicity(synthesis_output: dict) -> dict:
    '''
    Run the Toxicity Agent. Predicts ADMET profiles and assigns safety verdicts.
    Args:
        synthesis_output: dict returned by run_synthesis()
    Returns:
        dict with assessed_molecules, advanced, eliminated, summary
    '''
    molecules = synthesis_output.get('molecules', [])
    if not molecules:
        return {
            'error': 'No molecules received from synthesis agent',
            'assessed_molecules': [], 'advanced': [], 'eliminated': [],
            'summary': {'total_assessed': 0, 'total_advanced': 0,
                        'total_eliminated': 0, 'key_finding': 'No molecules to assess'}
        }

    llm   = ChatGroq(model=LLM_MODEL, temperature=0.1)
    tools = [predict_admet, apply_safety_filters]
    agent = create_react_agent(llm, tools)

    molecules_json = json.dumps(molecules)
    user_message = (
        f'Assess the ADMET safety profile for these {len(molecules)} drug candidates:\n'
        f'{molecules_json}\n\n'
        f'Run ADMET prediction, apply safety filters, and return the assessment.'
    )

    try:
        result = await asyncio.wait_for(
            agent.ainvoke({
                'messages': [
                    SystemMessage(content=SYSTEM_PROMPT),
                    HumanMessage(content=user_message)
                ]
            }),
            timeout=40.0
        )
        final = result['messages'][-1].content
        import re
        clean = re.sub(r'```(?:json)?\s*', '', final).strip()
        clean = re.sub(r'```\s*$', '', clean).strip()
        parsed = json.loads(clean)
        if 'assessed_molecules' not in parsed:
            raise ValueError('Missing assessed_molecules key')
        return parsed
    except asyncio.TimeoutError:
        return {'error': 'Toxicity agent timed out after 40 seconds',
                'assessed_molecules': [], 'advanced': [], 'eliminated': [],
                'summary': {'total_assessed': 0, 'total_advanced': 0,
                            'total_eliminated': 0, 'key_finding': 'Timeout'}}
    except Exception as e:
        import traceback; traceback.print_exc()
        return {'error': f'Toxicity agent failed: {str(e)}',
                'assessed_molecules': [], 'advanced': [], 'eliminated': [],
                'summary': {'total_assessed': 0, 'total_advanced': 0,
                            'total_eliminated': 0, 'key_finding': str(e)}}

if __name__ == '__main__':
    mock_synthesis = {
        'molecules': [
            { 
                'id': 'MOL-001', 'rank': 1,
                'smiles': 'CCOc1ccc2ncnc(Nc3cccc(Cl)c3)c2c1',
                'mw': 393.8, 'logp': 3.4, 'hbd': 1, 'hba': 5,
                'lipinski_pass': True, 'overall_score': 78
            },
            {  
                'id': 'MOL-002', 'rank': 2,
                'smiles': 'Cc1ccc(-c2cc(NC(=O)c3ccc(CN4CCN(C)CC4)cc3)no2)cc1',
                'mw': 420.5, 'logp': 2.9, 'hbd': 2, 'hba': 7,
                'lipinski_pass': True, 'overall_score': 72
            },
        ]
    }
    print('Testing Toxicity Agent (A3)...')
    print('Input: 2 mock molecules')
    print('-' * 60)
    result = asyncio.run(run_toxicity(mock_synthesis))
    if 'error' in result and result.get('error'):
        print(f'FAILED: {result["error"]}')
    else:
        summary = result.get('summary', {})
        print(f'SUCCESS: {summary.get("total_assessed")} assessed')
        print(f'  Advanced:  {summary.get("total_advanced")}')
        print(f'  Eliminated: {summary.get("total_eliminated")}')
        print(f'  Key finding: {summary.get("key_finding")}')
        for m in result.get('assessed_molecules', []):
            print(f'  {m["id"]}  hERG:{m.get("admet",{}).get("herg"):.2f}  AMES:{m.get("admet",{}).get("ames"):.2f}  verdict:{m.get("verdict")}')
    print('-' * 60)
