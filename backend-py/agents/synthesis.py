import os, json, re, asyncio
from typing import Optional
from dotenv import load_dotenv

from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors, QED

from langchain_groq import ChatGroq
from langchain_core.tools import tool
from langgraph.prebuilt import create_react_agent
from langchain_core.messages import HumanMessage, SystemMessage

load_dotenv()

LLM_MODEL = 'llama-3.3-70b-versatile'

@tool
def generate_smiles(candidate_class: str, n: int = 12) -> str:
    '''Generate diverse SMILES strings for a specified drug class.
    Uses LLM chemistry knowledge to create novel drug-like molecules.
    Args:
        candidate_class: Description of the type of molecule to generate
        n: Number of SMILES strings to generate (default 12, max 15)
    Returns:
        JSON array string of SMILES strings
    '''
    llm = ChatGroq(model=LLM_MODEL, temperature=0.7)

    prompt = f'''You are a computational medicinal chemist.
Generate exactly {min(n, 15)} novel SMILES strings for: {candidate_class}

Requirements for each SMILES:
- Must be a valid SMILES string that RDKit can parse
- Molecular weight between 350 and 550 Da
- Contains the key pharmacophore for this drug class
- Structurally diverse from each other (different scaffolds when possible)
- Drug-like (not peptides, not polymers, not inorganic salts)

Return ONLY a valid JSON array of SMILES strings. Nothing else.
Example format: ["CCOc1ccc2ncnc(Nc3ccc...", "COc1cc2c(Nc3..."]
Do not include any explanation, numbering, or text outside the JSON array.'''

    try:
        response = llm.invoke(prompt)
        content = response.content.strip()
        content = re.sub(r'```(?:json)?\s*', '', content).strip()
        content = re.sub(r'```\s*$', '', content).strip()
        parsed = json.loads(content)
        if not isinstance(parsed, list):
            return '[]'
        return json.dumps(parsed)
    except Exception:
        return '[]'


def calc_synth_score(mol) -> float:
    rings = rdMolDescriptors.CalcNumRings(mol)
    rot   = rdMolDescriptors.CalcNumRotatableBonds(mol)
    chiral = len(Chem.FindMolChiralCenters(mol, includeUnassigned=True))
    mw    = Descriptors.MolWt(mol)
    score = 1.0 + (rings * 0.5) + (rot * 0.2) + (chiral * 0.8) + (max(0, mw - 400) * 0.01)
    return round(min(10.0, max(1.0, score)), 1)


def calc_overall_score(mol, mw, logp, hbd, hba, synth, qed_val, lipinski_pass) -> int:
    if not lipinski_pass:
        return int(qed_val * 40)
    score = qed_val * 50
    score += max(0, 15 - abs(mw - 400) * 0.1)
    score += max(0, 15 - abs(logp - 2.5) * 3)
    score -= max(0, (synth - 3) * 2)
    return int(min(100, max(0, score)))


@tool
def validate_and_score_smiles(smiles_json: str) -> str:
    '''Validate SMILES strings with RDKit and score by drug-likeness.
    Applies Lipinski Rule of Five. Returns ranked scored molecules.
    Args:
        smiles_json: JSON array of SMILES strings from generate_smiles
    Returns:
        JSON array of scored molecule objects sorted by overall_score descending
    '''
    try:
        smiles_list = json.loads(smiles_json)
    except Exception:
        return '[]'

    results = []
    for i, smi in enumerate(smiles_list):
        mol = Chem.MolFromSmiles(str(smi))
        if mol is None:
            continue

        mw    = round(Descriptors.MolWt(mol), 2)
        logp  = round(Descriptors.MolLogP(mol), 2)
        hbd   = rdMolDescriptors.CalcNumHBD(mol)
        hba   = rdMolDescriptors.CalcNumHBA(mol)
        tpsa  = round(Descriptors.TPSA(mol), 1)
        rot   = rdMolDescriptors.CalcNumRotatableBonds(mol)
        qed_v = round(QED.qed(mol), 3)
        synth = calc_synth_score(mol)

        failures = []
        if mw  >= 500: failures.append(f'MW {mw:.0f} >= 500')
        if logp >= 5:  failures.append(f'LogP {logp:.1f} >= 5')
        if hbd  >= 5:  failures.append(f'HBD {hbd} >= 5')
        if hba  >= 10: failures.append(f'HBA {hba} >= 10')
        lipinski_pass = len(failures) == 0

        overall = calc_overall_score(mol, mw, logp, hbd, hba, synth, qed_v, lipinski_pass)

        results.append({
            'id':              f'MOL-{i+1:03d}',
            'smiles':          smi,
            'mw':              mw,
            'logp':            logp,
            'hbd':             hbd,
            'hba':             hba,
            'tpsa':            tpsa,
            'rotatable_bonds': rot,
            'qed':             qed_v,
            'synth_score':     synth,
            'lipinski_pass':   lipinski_pass,
            'lipinski_failures': failures,
            'overall_score':   overall,
        })

    results.sort(key=lambda x: (not x['lipinski_pass'], -x['overall_score']))

    for rank, mol in enumerate(results, 1):
        mol['rank'] = rank

    return json.dumps(results)


SYSTEM_PROMPT = """You are a computational medicinal chemist specialising in
kinase inhibitor drug design.

Your task: Given a candidate drug class from a hypothesis agent, generate novel
molecular structures and evaluate their drug-likeness.

INSTRUCTIONS:
1. Call generate_smiles with the candidate_class to get 12 SMILES structures.

2. Call validate_and_score_smiles with the generated SMILES to get scored molecules.

3. If fewer than 3 valid molecules pass Lipinski (lipinski_pass=true), call
   generate_smiles AGAIN with a modified description emphasizing lower MW and
   lower LogP, then validate again.

4. Return a JSON object with this exact structure:
{
  "molecules": [{"id":"...", "rank":1, "overall_score":10}], 
  "total_generated": 12,
  "total_valid": 9,
  "total_lipinski_pass": 4,
  "total_eliminated": 8,
  "candidate_class_used": "..."
}

IMPORTANT: molecules array must contain at most 5 items and must be sorted by overall_score.
Return ONLY valid JSON. No Markdown fences, no preamble."""

async def run_synthesis(hypothesis_output: dict) -> dict:
    '''
    Run the Synthesis Agent. Generates SMILES and scores them.
    Args:
        hypothesis_output: dict returned by run_hypothesis()
    Returns:
        dict with top molecules and generation stats
    '''
    mechanisms = hypothesis_output.get('mechanisms', [])
    if not mechanisms:
        return {
            'error': 'No mechanisms received from hypothesis agent',
            'molecules': [], 'total_generated': 0, 'total_valid': 0,
            'total_lipinski_pass': 0, 'total_eliminated': 0,
            'candidate_class_used': 'None'
        }
    
    top_mech = sorted(mechanisms, key=lambda x: x.get('rank', 999))[0]
    candidate_class = top_mech.get('candidate_class', 'Novel inhibitor')

    llm   = ChatGroq(model=LLM_MODEL, temperature=0.1)
    tools = [generate_smiles, validate_and_score_smiles]
    agent = create_react_agent(llm, tools)

    user_message = (
        f'Candidate class: {candidate_class}\n\n'
        f'Generate diverse molecules, score them, and return the top 5 valid candidates '
        f'along with summary statistics in strict JSON format.'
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
        clean = re.sub(r'```(?:json)?\s*', '', final).strip()
        clean = re.sub(r'```\s*$', '', clean).strip()
        parsed = json.loads(clean)
        
        if 'molecules' not in parsed:
            raise ValueError('Missing molecules key in LLM output')
            
        return parsed
    except asyncio.TimeoutError:
        return {
            'error': 'Synthesis agent timed out after 40 seconds',
            'molecules': [], 'total_generated': 0, 'total_valid': 0,
            'total_lipinski_pass': 0, 'total_eliminated': 0,
            'candidate_class_used': candidate_class
        }
    except Exception as e:
        import traceback; traceback.print_exc()
        return {
            'error': f'Synthesis agent failed: {str(e)}',
            'molecules': [], 'total_generated': 0, 'total_valid': 0,
            'total_lipinski_pass': 0, 'total_eliminated': 0,
            'candidate_class_used': candidate_class
        }

if __name__ == '__main__':
    mock_hypothesis = {
        'mechanisms': [{
            'rank': 1,
            'mechanism': 'Covalent Cys797 inhibition',
            'candidate_class': '4th-gen acrylamide covalent EGFR inhibitor with extended back-pocket binding for C797S resistance',
            'key_pmids': ['29151359', '26632267'],
            'confidence': 'high',
        }]
    }
    print('Testing Synthesis Agent (A2)...')
    print('Input: EGFR covalent inhibitor candidate class')
    print('-' * 60)
    result = asyncio.run(run_synthesis(mock_hypothesis))
    if 'error' in result and result.get('error'):
        print(f'FAILED: {result["error"]}')
    else:
        mols = result.get('molecules', [])
        print(f'SUCCESS: {len(mols)} molecules returned')
        print(f'Generated: {result.get("total_generated")}  Valid: {result.get("total_valid")}  Lipinski pass: {result.get("total_lipinski_pass")}')
        for m in mols:
            lk = 'PASS' if m['lipinski_pass'] else 'FAIL'
            print(f'  #{m["rank"]} {m["id"]}  MW:{m["mw"]}  LogP:{m["logp"]}  Score:{m["overall_score"]}  Ro5:{lk}')
    print('-' * 60)
    print('Test complete. Expect 3-5 molecules with lipinski_pass=true.')
