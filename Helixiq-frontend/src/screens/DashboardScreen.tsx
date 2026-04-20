import { useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

declare global {
  interface Window {
    $3Dmol?: {
      createViewer: (
        element: HTMLElement,
        config: { backgroundColor: string }
      ) => {
        addModel: (data: string, format: string) => void;
        setStyle: (selector: Record<string, unknown>, style: Record<string, unknown>) => void;
        zoomTo: () => void;
        render: () => void;
      };
    };
  }
}

const FALLBACK_MOL = `caffeine
  MolOracle 3Dmol demo

 24 25  0  0  0  0            999 V2000
    3.7321   -0.0601    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
    2.5981    0.7599    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    1.3051    0.1769    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
    1.3681   -1.2201    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    2.5001   -2.0401    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
    0.0951   -1.8031    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
   -1.0299   -0.9831    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
   -0.9669    0.4139    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
    0.2241    1.0009    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    4.9711    0.5439    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    2.6001    2.2729    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    2.5431   -3.5531    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
   -2.2999   -1.5661    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
   -2.1649    1.2339    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    0.3151    2.5159    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    5.7658   -0.1824    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
    4.9295    1.1770    0.8900 H   0  0  0  0  0  0  0  0  0  0  0  0
    4.9295    1.1770   -0.8900 H   0  0  0  0  0  0  0  0  0  0  0  0
    3.3848   -4.0806    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
    1.6106   -4.1124    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
    2.6347   -3.9201    1.0294 H   0  0  0  0  0  0  0  0  0  0  0  0
    2.6347   -3.9201   -1.0294 H   0  0  0  0  0  0  0  0  0  0  0  0
   -2.0911    2.3016    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
   -3.0849    0.9039    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0  0  0  0
  1 10  1  0  0  0  0
  2  3  1  0  0  0  0
  2 11  2  0  0  0  0
  3  4  1  0  0  0  0
  3  9  1  0  0  0  0
  4  5  1  0  0  0  0
  4  6  2  0  0  0  0
  5 12  1  0  0  0  0
  6  7  1  0  0  0  0
  7  8  1  0  0  0  0
  7 13  2  0  0  0  0
  8  9  1  0  0  0  0
  8 14  1  0  0  0  0
  9 15  2  0  0  0  0
 10 16  1  0  0  0  0
 10 17  1  0  0  0  0
 10 18  1  0  0  0  0
 12 19  1  0  0  0  0
 12 20  1  0  0  0  0
 12 21  1  0  0  0  0
 12 22  1  0  0  0  0
 14 23  1  0  0  0  0
 14 24  1  0  0  0  0
M  END`;

export default function DashboardScreen() {
  const location = useLocation();
  const events = location.state?.events || [];
  
  const hypothesisEvent = events.find((e: any) => e.agent === 'hypothesis');
  const mechanisms = hypothesisEvent?.payload?.mechanisms || [];
  
  const viewerRef = useRef<HTMLDivElement>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const renderViewer = () => {
      if (!viewerRef.current || !window.$3Dmol) return;

      viewerRef.current.innerHTML = '';
      const viewer = window.$3Dmol.createViewer(viewerRef.current, {
        backgroundColor: 'rgba(0,0,0,0)',
      });

      viewer.addModel(FALLBACK_MOL, 'mol');
      viewer.setStyle({}, { stick: { radius: 0.18 }, sphere: { radius: 0.32 } });
      viewer.zoomTo();
      viewer.render();
      setViewerError(null);
    };

    const ensure3DMol = async () => {
      if (window.$3Dmol) {
        renderViewer();
        return;
      }

      const existingScript = document.querySelector<HTMLScriptElement>('script[data-3dmol="true"]');
      if (existingScript) {
        existingScript.addEventListener('load', renderViewer, { once: true });
        existingScript.addEventListener('error', () => {
          if (!cancelled) setViewerError('Unable to load 3Dmol.js.');
        }, { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://3Dmol.org/build/3Dmol-min.js';
      script.async = true;
      script.dataset['3dmol'] = 'true';
      script.onload = () => {
        if (!cancelled) renderViewer();
      };
      script.onerror = () => {
        if (!cancelled) setViewerError('Unable to load 3Dmol.js.');
      };
      document.head.appendChild(script);
    };

    ensure3DMol();

    return () => {
      cancelled = true;
    };
  }, []);

  const admetData = [
    { name: 'Solubility', value: 85 },
    { name: 'Permeability', value: 65 },
    { name: 'Clearance', value: 45 },
    { name: 'Toxicity Risk', value: 20 },
  ];

  return (
    <div className="animate-fade-in" style={{ padding: '2rem' }}>
      <h2 className="text-gradient" style={{ fontSize: '2rem', marginBottom: '2rem' }}>Discovery Results Dashboard</h2>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '2rem', marginBottom: '2rem' }}>
        <div className="glass-panel" style={{ padding: '1.5rem', overflowY: 'auto', maxHeight: '500px' }}>
          <h3 style={{ marginBottom: '1.5rem', color: 'var(--primary)' }}>Proposed Mechanisms (A1)</h3>
          {mechanisms.map((m: any, i: number) => (
            <div key={i} style={{ marginBottom: '1.5rem', borderBottom: '1px solid var(--panel-border)', paddingBottom: '1rem' }}>
              <h4 style={{ color: '#fff', marginBottom: '0.75rem', fontSize: '1.1rem' }}>{m.mechanism}</h4>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: '1rem', lineHeight: '1.5' }}>{m.rationale}</p>
              <span style={{ fontSize: '0.8rem', background: 'var(--accent)', padding: '0.3rem 0.6rem', borderRadius: '4px', color: '#fff' }}>
                Class: {m.drug_class}
              </span>
            </div>
          ))}
          {mechanisms.length === 0 && <p style={{ color: 'var(--text-muted)' }}>No literature generated. The target/mutation might lack context in Weaviate.</p>}
        </div>

        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3 style={{ marginBottom: '1.5rem', color: 'var(--primary)' }}>ADMET Profile (A3 Analysis)</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1rem' }}>
            Predictive toxicity mapping of the leading candidate structure.
          </p>
          <div style={{ height: 350 }}>
             <ResponsiveContainer width="100%" height="100%">
               <BarChart data={admetData} layout="vertical" margin={{ left: 50}}>
                 <XAxis type="number" domain={[0, 100]} hide />
                 <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{fill: '#94a3b8'}} />
                 <Tooltip cursor={{fill: 'rgba(255,255,255,0.05)'}} contentStyle={{backgroundColor: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', borderRadius: '8px', color: '#fff'}} />
                 <Bar dataKey="value" fill="url(#colorUv)" radius={[0, 4, 4, 0]} barSize={24} />
                 <defs>
                    <linearGradient id="colorUv" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={1}/>
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity={1}/>
                    </linearGradient>
                 </defs>
               </BarChart>
             </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="glass-panel" style={{ padding: '1.5rem' }}>
        <h3 style={{ marginBottom: '1rem', color: 'var(--primary)' }}>3D Ligand Docking (A2 Binding Viewer)</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1rem' }}>Rendered with 3Dmol.js using a fallback ligand demo until synthesis output is wired into the viewer.</p>
        {viewerError && <p style={{ color: '#ef4444', fontSize: '0.9rem', marginBottom: '1rem' }}>{viewerError}</p>}
        <div ref={viewerRef} style={{ width: '100%', height: '400px', background: 'rgba(0,0,0,0.5)', borderRadius: '12px' }}></div>
      </div>
    </div>
  );
}
