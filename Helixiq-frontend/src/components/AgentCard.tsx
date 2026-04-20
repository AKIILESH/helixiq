import type { AgentStatus } from '../types';
import { Loader2, CheckCircle, XCircle } from 'lucide-react';

interface AgentCardProps {
  agentId: string;
  name: string;
  timeRange: string;
  description: string;
  status: AgentStatus;
  summary?: string;
  latencyMs?: number;
  accentColor: string;
}

export default function AgentCard({ name, timeRange, description, status, summary, latencyMs, accentColor }: AgentCardProps) {
  const getStyles = () => {
    switch(status) {
      case 'running': return { border: `1.5px solid ${accentColor}`, bg: '#111827', boxShadow: `0 0 15px ${accentColor}40` };
      case 'done': return { border: '1.5px solid #0D9E75', bg: '#0D1F18', boxShadow: 'none' };
      case 'error': return { border: '1.5px solid #EF4444', bg: '#1F0F0F', boxShadow: 'none' };
      default: return { border: '1px solid #1E293B', bg: '#111827', boxShadow: 'none' };
    }
  };

  const s = getStyles();

  return (
    <div style={{ border: s.border, background: s.bg, boxShadow: s.boxShadow, borderRadius: '12px', padding: '24px', transition: 'all 0.3s' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
        <h3 style={{ color: status === 'done' ? '#F1F5F9' : '#F1F5F9', margin: 0, fontSize: '18px', fontWeight: status === 'done' ? 600 : 500, opacity: status === 'waiting' ? 0.6 : 1 }}>
          {name}
        </h3>
        {status === 'running' && <Loader2 size={20} color={accentColor} style={{ animation: 'spin 2s linear infinite' }} />}
        {status === 'done' && <CheckCircle size={20} color="#0D9E75" />}
        {status === 'error' && <XCircle size={20} color="#EF4444" />}
      </div>
      
      {status === 'waiting' && <div style={{ color: '#94A3B8', fontSize: '13px' }}>{timeRange}</div>}
      
      <p style={{ color: '#94A3B8', fontSize: '14px', lineHeight: 1.5, margin: '12px 0', opacity: status === 'waiting' ? 0.6 : 1 }}>
        {description}
      </p>

      {status === 'running' && <div style={{ color: accentColor, fontSize: '14px', fontWeight: 500, marginTop: '16px' }}>Processing...</div>}
      {status === 'waiting' && <div style={{ color: '#475569', fontSize: '14px', marginTop: '16px' }}>Awaiting...</div>}
      {status === 'error' && <div style={{ color: '#EF4444', fontSize: '14px', marginTop: '16px' }}>Agent failed</div>}
      
      {status === 'done' && (
        <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '16px' }}>
          <p style={{ color: '#0D9E75', fontSize: '14px', margin: '0 0 8px 0', lineHeight: 1.4 }}>{summary}</p>
          {latencyMs && <div style={{ color: '#475569', fontSize: '12px' }}>⏱ {latencyMs}ms latency</div>}
        </div>
      )}
    </div>
  );
}
