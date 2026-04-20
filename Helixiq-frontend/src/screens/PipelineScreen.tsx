import { useEffect, useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import AgentCard from '../components/AgentCard';
import type { AgentStatus, AgentEvent } from '../types';
import { API_BASE } from '../config';

const AGENT_CONFIGS = [
  {
    agentId: 'hypothesis',
    name: 'Hypothesis Agent',
    timeRange: '0–18 sec',
    description: 'RAG search over 30M PubMed papers to identify binding mechanisms',
    accentColor: '#0D9E75',
  },
  {
    agentId: 'synthesis',
    name: 'Synthesis Agent',
    timeRange: '18–40 sec',
    description: 'Generates SMILES structures, scores by Lipinski Rule of Five',
    accentColor: '#3B82F6',
  },
  {
    agentId: 'toxicity',
    name: 'Toxicity Agent',
    timeRange: '40–62 sec',
    description: 'Predicts full ADMET profile via graph neural network',
    accentColor: '#8B5CF6',
  },
  {
    agentId: 'regulatory',
    name: 'Regulatory Writer',
    timeRange: '62–85 sec',
    description: 'Writes FDA IND pre-submission document in regulatory language',
    accentColor: '#F59E0B',
  },
];

export default function PipelineScreen() {
  const { runId } = useParams<{ runId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { target, mutation, indication } = location.state ?? {};

  const [agents, setAgents] = useState<Record<string, AgentStatus>>({
    hypothesis: 'waiting',
    synthesis: 'waiting',
    toxicity: 'waiting',
    regulatory: 'waiting',
  });
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const [latencies, setLatencies] = useState<Record<string, number>>({});
  const [elapsed, setElapsed] = useState(0);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    const es = new EventSource(`${API_BASE}/api/discover/${runId}/stream`);

    es.onmessage = (event) => {
      const data: AgentEvent = JSON.parse(event.data);

      if (data.agent === 'done') {
        es.close();
        setIsDone(true);
        setTimeout(() => navigate(`/results/${runId}`), 1500);
        return;
      }

      setAgents(prev => ({ ...prev, [data.agent]: data.status }));
      if (data.summary) setSummaries(prev => ({ ...prev, [data.agent]: data.summary! }));
      if (data.latency_ms) setLatencies(prev => ({ ...prev, [data.agent]: data.latency_ms! }));
    };

    es.onerror = () => {
      es.close();
    };

    const timer = setInterval(() => setElapsed(s => s + 1), 1000);

    return () => { es.close(); clearInterval(timer); };
  }, [runId, navigate]);

  return (
    <div style={{ background: '#0A0F1E', minHeight: '100vh', display: 'flex', flexDirection: 'column', color: '#F1F5F9', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ padding: '24px 48px', borderBottom: '1px solid #1E293B', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>Live Pipeline</h2>
        {target && (
          <div style={{ display: 'flex', gap: '8px' }}>
            <span style={{ background: '#111827', border: '1px solid #1E293B', padding: '4px 12px', borderRadius: '16px', fontSize: '13px', color: '#94A3B8' }}>{target}</span>
            <span style={{ background: '#111827', border: '1px solid #1E293B', padding: '4px 12px', borderRadius: '16px', fontSize: '13px', color: '#94A3B8' }}>{mutation}</span>
            <span style={{ background: '#111827', border: '1px solid #1E293B', padding: '4px 12px', borderRadius: '16px', fontSize: '13px', color: '#94A3B8' }}>{indication}</span>
          </div>
        )}
      </div>

      <div style={{ flex: 1, padding: '48px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '24px', maxWidth: '900px', width: '100%', marginBottom: '48px' }}>
          {AGENT_CONFIGS.map(cfg => (
            <AgentCard
              key={cfg.agentId}
              {...cfg}
              status={agents[cfg.agentId]}
              summary={summaries[cfg.agentId]}
              latencyMs={latencies[cfg.agentId]}
            />
          ))}
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '48px', fontWeight: 600, color: 'white', display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '16px' }}>
            {elapsed}s elapsed
            <span style={{ fontSize: '20px', color: '#64748B', fontWeight: 400 }}>{'< 90s target'}</span>
          </div>
          {isDone && (
            <div style={{ color: '#0D9E75', marginTop: '16px', fontSize: '16px', fontWeight: 500 }}>
              Complete — redirecting to results...
            </div>
          )}
        </div>
      </div>
      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      `}</style>
    </div>
  );
}
