export type AgentStatus = 'waiting' | 'running' | 'done' | 'error';

export interface AgentEvent {
  agent: 'hypothesis' | 'synthesis' | 'toxicity' | 'regulatory' | 'done';
  status: 'running' | 'done' | 'error';
  summary?: string;
  output?: unknown;
  latency_ms?: number;
}

export interface Mechanism {
  rank: number;
  mechanism: string;
  rationale: string;
  candidate_class: string;
  key_pmids: string[];
  confidence: 'high' | 'medium' | 'low';
  prior_art: string;
}

export interface Molecule {
  id: string;           
  smiles: string;
  rank: number;
  mw: number;           
  logp: number;
  hbd: number;          
  hba: number;          
  synth_score: number;  
  lipinski_pass: boolean;
  admet: ADMETProfile;
  overall_score: number; 
}

export interface ADMETProfile {
  herg: number;         
  ames: number;         
  hepatotox: number;    
  caco2: number;        
  bbb: number;          
  cyp3a4: number;       
  overall_safe: boolean;
}

export interface DiscoveryResult {
  run_id: string;
  target: string;
  mutation: string;
  indication: string;
  hypothesis: { mechanisms: Mechanism[]; target_summary: string; unmet_need: string; };
  molecules: Molecule[];
  regulatory_doc: string;  
  total_runtime_ms: number;
}
