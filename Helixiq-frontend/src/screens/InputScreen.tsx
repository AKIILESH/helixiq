import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE } from '../config';

export default function InputScreen() {
  const [target, setTarget]       = useState('');       
  const [mutation, setMutation]   = useState('');       
  const [indication, setIndication] = useState('');    
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await axios.post(`${API_BASE}/api/discover`, {
        target: target.trim().toUpperCase(),
        mutation: mutation.trim().toUpperCase(),
        indication: indication.trim()
      });
      const { run_id } = response.data;
      navigate(`/pipeline/${run_id}`, {
        state: { target, mutation, indication }
      });
    } catch (err) {
      setError('Could not connect to MolOracle API. Is the backend running?');
      setLoading(false);
    }
  }

  const isValid = target.trim().length >= 2 && mutation.trim().length >= 2 && indication.trim().length >= 5;

  return (
    <div style={{ background: '#0A0F1E', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ background: '#111827', border: '1px solid #1E293B', borderRadius: '16px', padding: '48px', width: '100%', maxWidth: '520px' }}>
        <div style={{ display: 'inline-block', background: 'rgba(13, 158, 117, 0.2)', color: '#0D9E75', padding: '4px 12px', borderRadius: '9999px', fontSize: '12px', fontWeight: 600, marginBottom: '16px' }}>
          Multi-Agent Pipeline
        </div>
        <h1 style={{ color: 'white', fontSize: '28px', fontWeight: 600, margin: '0 0 8px 0' }}>Configure Target</h1>
        <p style={{ color: '#64748B', fontSize: '14px', margin: '0 0 32px 0' }}>Provide the biological parameters to initialize the multi-agent discovery pipeline.</p>
        
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <label style={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: '11px', color: '#94A3B8', marginBottom: '8px' }}>Target Protein</label>
            <input 
              value={target}
              onChange={e => setTarget(e.target.value)}
              onBlur={() => setTarget(target.toUpperCase())}
              placeholder="e.g. EGFR, KRAS, HER2"
              required
              style={{ width: '100%', boxSizing: 'border-box', background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', color: 'white', padding: '12px 16px', fontSize: '15px', outline: 'none', transition: 'border-color 0.2s' }}
              onFocus={e => e.target.style.borderColor = '#0D9E75'}
              onBlurCapture={e => e.target.style.borderColor = '#334155'}
            />
          </div>
          <div>
            <label style={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: '11px', color: '#94A3B8', marginBottom: '8px' }}>Key Mutation</label>
            <input 
              value={mutation}
              onChange={e => setMutation(e.target.value)}
              placeholder="e.g. L858R, G12C"
              required
              style={{ width: '100%', boxSizing: 'border-box', background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', color: 'white', padding: '12px 16px', fontSize: '15px', outline: 'none', transition: 'border-color 0.2s' }}
              onFocus={e => e.target.style.borderColor = '#0D9E75'}
              onBlurCapture={e => e.target.style.borderColor = '#334155'}
            />
          </div>
          <div>
            <label style={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: '11px', color: '#94A3B8', marginBottom: '8px' }}>Clinical Indication</label>
            <input 
              value={indication}
              onChange={e => setIndication(e.target.value)}
              placeholder="e.g. Non-Small Cell Lung Cancer"
              required
              style={{ width: '100%', boxSizing: 'border-box', background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', color: 'white', padding: '12px 16px', fontSize: '15px', outline: 'none', transition: 'border-color 0.2s' }}
              onFocus={e => e.target.style.borderColor = '#0D9E75'}
              onBlurCapture={e => e.target.style.borderColor = '#334155'}
            />
          </div>
          
          <button 
            type="submit" 
            disabled={loading || !isValid}
            style={{ 
              marginTop: '12px',
              background: loading || !isValid ? '#0B8A65' : '#0D9E75', 
              color: 'white', 
              borderRadius: '8px', 
              width: '100%', 
              height: '48px', 
              fontSize: '15px', 
              fontWeight: 600, 
              border: 'none', 
              cursor: loading || !isValid ? 'not-allowed' : 'pointer',
              opacity: loading || !isValid ? 0.5 : 1,
              transition: 'background 0.2s',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            {loading ? (
              <>
                <div style={{ width: '16px', height: '16px', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: 'white', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                Initializing pipeline...
              </>
            ) : 'Start Autonomous Discovery'}
          </button>
          
          {error && <div style={{ color: '#EF4444', textAlign: 'center', fontSize: '14px', marginTop: '8px' }}>{error}</div>}
        </form>
      </div>
      <style>{`
        @keyframes spin { 100% { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
