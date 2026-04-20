import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer } from 'recharts';
import ReactMarkdown from 'react-markdown';
import { API_BASE } from '../config';
import type { DiscoveryResult } from '../types';

export default function ResultsScreen() {
  const { runId } = useParams<{ runId: string }>();
  const navigate = useNavigate();
  const [result, setResult] = useState<DiscoveryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const viewerRef = useRef<HTMLDivElement>(null);
  const viewerInstanceRef = useRef<any>(null);

  useEffect(() => {
    axios.get(`${API_BASE}/api/discover/${runId}/result`)
      .then(r => { setResult(r.data); setLoading(false); })
      .catch(() => { setError('Failed to load results'); setLoading(false); });
  }, [runId]);

  const handleExport = () => { window.print(); };

  const topMol = result?.molecules?.[0];
  let radarData: any[] = [];
  if (topMol?.admet) {
    const { admet } = topMol;
    radarData = [
      { axis: 'hERG Safety', value: (1 - admet.herg) * 100 },
      { axis: 'Non-Mutagenic', value: (1 - admet.ames) * 100 },
      { axis: 'Liver Safe', value: (1 - admet.hepatotox) * 100 },
      { axis: 'Absorption', value: Math.min(100, (admet.caco2 + 6) / 6 * 100) },
      { axis: 'CNS Exclude', value: (1 - admet.bbb) * 100 },
      { axis: 'CYP3A4 Safe', value: (1 - admet.cyp3a4) * 100 },
    ];
  }

  // Function to convert SMILES to XYZ format (simplified)
  const smilesToXYZ = (smiles: string): string => {
    // This is a placeholder - in reality you'd need a chemical library
    // For now, we'll create a simple methane molecule as a fallback
    if (!smiles || smiles.length === 0) return '';

    // Check if it's a simple molecule
    if (smiles === 'C') {
      return `1
Methane
C 0.000 0.000 0.000
H 0.629 0.629 0.629
H -0.629 -0.629 0.629
H 0.629 -0.629 -0.629
H -0.629 0.629 -0.629`;
    }

    // Try to create a basic representation from SMILES
    // This is a simplified approach - for production, use a proper cheminformatics library
    const carbonCount = (smiles.match(/C/g) || []).length;
    const oxygenCount = (smiles.match(/O/g) || []).length;
    const nitrogenCount = (smiles.match(/N/g) || []).length;

    if (carbonCount === 0) return '';

    // Generate a simple structure (this is just for visualization)
    let xyz = `${carbonCount + oxygenCount + nitrogenCount}\nGenerated structure\n`;
    let x = 0;
    for (let i = 0; i < carbonCount; i++) {
      xyz += `C ${(x - carbonCount / 2) * 1.2} ${Math.sin(x) * 0.5} ${Math.cos(x) * 0.5}\n`;
      x++;
    }
    for (let i = 0; i < oxygenCount; i++) {
      xyz += `O ${(x - carbonCount / 2) * 1.2} ${Math.sin(x) * 0.5 + 1} ${Math.cos(x) * 0.5}\n`;
      x++;
    }
    for (let i = 0; i < nitrogenCount; i++) {
      xyz += `N ${(x - carbonCount / 2) * 1.2} ${Math.sin(x) * 0.5 - 1} ${Math.cos(x) * 0.5}\n`;
      x++;
    }

    return xyz;
  };

  // Function to fetch 3D structure from online service
  const fetch3DStructure = async (smiles: string): Promise<string | null> => {
    try {
      // Using the NCI Cactus service to convert SMILES to 3D SDF
      const response = await axios.get(
        `https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(smiles)}/sdf`,
        { responseType: 'text', timeout: 10000 }
      );
      return response.data;
    } catch (err) {
      console.log('Failed to fetch 3D structure, using fallback');
      return null;
    }
  };

  // Function to render molecule
  const renderMolecule = async () => {
    if (!viewerRef.current || !window.$3Dmol || !topMol?.smiles) {
      console.log('Cannot render - missing requirements');
      return false;
    }

    try {
      // Ensure container has size
      if (viewerRef.current.clientWidth === 0 || viewerRef.current.clientHeight === 0) {
        console.log('Viewer container not ready, retrying...');
        setTimeout(() => renderMolecule(), 100);
        return false;
      }

      // Clear previous content
      viewerRef.current.innerHTML = '';

      // Create viewer with explicit dimensions
      const viewer = window.$3Dmol.createViewer(viewerRef.current, {
        backgroundColor: "0x111827"
      });

      viewerInstanceRef.current = viewer;

      let modelAdded = false;

      // Try to fetch 3D structure from online service first
      const sdfData = await fetch3DStructure(topMol.smiles);
      if (sdfData) {
        viewer.addModel(sdfData, 'sdf');
        modelAdded = true;
        console.log('Added model from SDF');
      } else {
        // Try to generate simple representation
        const xyzData = smilesToXYZ(topMol.smiles);
        if (xyzData) {
          viewer.addModel(xyzData, 'xyz');
          modelAdded = true;
          console.log('Added model from generated XYZ');
        }
      }

      if (!modelAdded) {
        // Create a simple sphere as placeholder
        setViewerError('Could not generate 3D structure. Showing placeholder.');
        viewer.addModel('1\nPlaceholder\nC 0 0 0', 'xyz');
      }

      // Set style
      viewer.setStyle({}, {
        stick: { radius: 0.15 },
        sphere: { radius: 0.3 }
      });

      // Zoom and render
      viewer.zoomTo();
      viewer.render();

      setViewerError(null);
      console.log('Molecule rendered successfully');
      return true;
    } catch (err) {
      console.error('3D rendering error:', err);
      setViewerError(`Unable to render molecule: ${err instanceof Error ? err.message : 'Unknown error'}`);
      return false;
    }
  };

  // Load 3Dmol.js library
  useEffect(() => {
    if (!topMol?.smiles) {
      console.log('No SMILES available');
      return;
    }

    let isMounted = true;
    let retryCount = 0;
    const maxRetries = 5;

    const initViewer = () => {
      if (!isMounted) return;

      if (window.$3Dmol) {
        setViewerReady(true);
        // Small delay to ensure DOM is ready
        setTimeout(() => {
          if (isMounted) renderMolecule();
        }, 200);
        return;
      }

      // Load 3Dmol.js
      const script = document.createElement('script');
      script.src = 'https://3dmol.org/build/3Dmol-min.js';
      script.async = true;

      script.onload = () => {
        if (isMounted) {
          console.log('3Dmol.js loaded');
          setViewerReady(true);
          setTimeout(() => {
            if (isMounted) renderMolecule();
          }, 200);
        }
      };

      script.onerror = () => {
        if (isMounted && retryCount < maxRetries) {
          retryCount++;
          console.log(`Retrying to load 3Dmol.js (${retryCount}/${maxRetries})...`);
          setTimeout(initViewer, 1000);
        } else if (isMounted) {
          console.error('Failed to load 3Dmol.js');
          setViewerError('Unable to load 3D viewer library');
          setViewerReady(false);
        }
      };

      document.head.appendChild(script);
    };

    initViewer();

    return () => {
      isMounted = false;
      if (viewerInstanceRef.current) {
        viewerInstanceRef.current = null;
      }
    };
  }, [topMol?.smiles]);

  // Handle window resize
  useEffect(() => {
    if (!viewerReady || !viewerInstanceRef.current) return;

    let resizeTimeout: number;

    const handleResize = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = window.setTimeout(() => {
        if (viewerInstanceRef.current && viewerRef.current && viewerRef.current.clientWidth > 0) {
          viewerInstanceRef.current.render();
        }
      }, 200);
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.clearTimeout(resizeTimeout);
    };
  }, [viewerReady]);

  if (loading) return <div style={{ color: 'white', padding: '48px', textAlign: 'center' }}>Loading Results...</div>;
  if (error || !result) return <div style={{ color: '#EF4444', padding: '48px', textAlign: 'center' }}>{error || 'No result data found'}</div>;

  return (
    <div style={{ background: '#0A0F1E', minHeight: '100vh', color: '#F1F5F9', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', padding: '48px' }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
          <div>
            <h1 style={{ fontSize: '32px', margin: '0 0 8px 0' }}>Discovery Results</h1>
            <p style={{ color: '#94A3B8', margin: 0 }}>{result.target} {result.mutation} | {result.indication}</p>
          </div>
          <button onClick={handleExport} style={{ background: 'transparent', border: '1px solid #0D9E75', color: '#0D9E75', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}>Export PDF</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '32px', marginBottom: '32px' }}>
          {/* Panel 1: Molecules */}
          <div style={{ background: '#111827', border: '1px solid #1E293B', borderRadius: '16px', padding: '24px' }}>
            <h3 style={{ margin: '0 0 24px 0', color: 'white' }}>Top Candidate Molecules</h3>
            {result.molecules?.map(mol => (
              <div key={mol.id} style={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', padding: '16px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span style={{ background: 'rgba(13, 158, 117, 0.2)', color: '#0D9E75', padding: '2px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 600 }}>{mol.id}</span>
                  <span style={{ fontSize: '20px', fontWeight: 700, color: mol.overall_score > 80 ? '#0D9E75' : mol.overall_score > 60 ? '#F59E0B' : '#EF4444' }}>{mol.overall_score}</span>
                </div>
                <div style={{ fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace', fontSize: '12px', wordBreak: 'break-all', marginBottom: '12px', color: '#CBD5E1' }} title={mol.smiles}>
                  {mol.smiles.length > 50 ? mol.smiles.substring(0, 50) + '...' : mol.smiles}
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11px', background: '#0F172A', padding: '2px 6px', borderRadius: '4px' }}>MW: {mol.mw}</span>
                  <span style={{ fontSize: '11px', background: '#0F172A', padding: '2px 6px', borderRadius: '4px' }}>LogP: {mol.logp}</span>
                  <span style={{ fontSize: '11px', background: '#0F172A', padding: '2px 6px', borderRadius: '4px' }}>HBD: {mol.hbd}</span>
                  <span style={{ fontSize: '11px', background: '#0F172A', padding: '2px 6px', borderRadius: '4px' }}>HBA: {mol.hba}</span>
                </div>
                <div style={{ display: 'flex', gap: '16px', alignItems: 'center', fontSize: '12px' }}>
                  <span style={{ color: mol.lipinski_pass ? '#0D9E75' : '#EF4444', fontWeight: 600 }}>{mol.lipinski_pass ? 'Ro5 PASS' : 'Ro5 FAIL'}</span>
                  <span style={{ color: '#94A3B8' }}>Synth: {mol.synth_score}/10</span>
                  <span style={{ color: '#94A3B8' }}>hERG: {mol.admet?.herg.toFixed(2)} | AMES: {mol.admet?.ames.toFixed(2)}</span>
                </div>
              </div>
            ))}
            {(!result.molecules || result.molecules.length === 0) && <div style={{ color: '#64748B' }}>No molecules generated.</div>}
          </div>

          {/* Panel 2: ADMET - Fixed container sizing */}
          <div style={{ background: '#111827', border: '1px solid #1E293B', borderRadius: '16px', padding: '24px' }}>
            <h3 style={{ margin: '0 0 24px 0', color: 'white' }}>ADMET Profile ({topMol?.id || 'N/A'})</h3>
            {topMol && radarData.length > 0 ? (
              <div style={{ width: '100%', height: '400px', minHeight: '400px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                    <PolarGrid stroke="#334155" />
                    <PolarAngleAxis dataKey="axis" tick={{ fill: '#94A3B8', fontSize: 12 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar name="ADMET" dataKey="value" stroke="#0D9E75" fill="#0D9E75" fillOpacity={0.4} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div style={{ color: '#64748B', textAlign: 'center', padding: '40px' }}>No ADMET data available</div>
            )}
          </div>
        </div>

        {/* Panel 3: 3D Molecule Viewer */}
        <div style={{ background: '#111827', border: '1px solid #1E293B', borderRadius: '16px', padding: '24px', marginBottom: '32px' }}>
          <h3 style={{ margin: '0 0 12px 0', color: 'white' }}>3D Molecule Viewer</h3>
          <p style={{ color: '#94A3B8', margin: '0 0 16px 0' }}>
            The top candidate is rendered with 3Dmol.js from its SMILES structure.
            {viewerReady && <span style={{ color: '#0D9E75', marginLeft: '8px' }}>✓ Viewer ready</span>}
          </p>

          {topMol?.smiles && (
            <div style={{
              background: '#1E293B',
              padding: '8px 12px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '12px',
              fontFamily: 'monospace',
              wordBreak: 'break-all'
            }}>
              <strong>SMILES:</strong> {topMol.smiles}
            </div>
          )}

          {viewerError && (
            <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #EF4444', borderRadius: '8px', padding: '12px', marginBottom: '16px' }}>
              <p style={{ color: '#EF4444', margin: 0 }}>{viewerError}</p>
            </div>
          )}

          {!topMol?.smiles ? (
            <div style={{ color: '#64748B', textAlign: 'center', padding: '40px' }}>No molecule available to render.</div>
          ) : (
            <>
              <div
                ref={viewerRef}
                style={{
                  width: '100%',
                  height: '450px',
                  minHeight: '450px',
                  background: '#111827',
                  borderRadius: '12px',
                  border: '1px solid #334155',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              />
              {!viewerReady && !viewerError && (
                <div style={{ textAlign: 'center', padding: '20px', color: '#94A3B8' }}>
                  Loading 3D viewer...
                </div>
              )}
              {viewerReady && !viewerError && (
                <div style={{ textAlign: 'center', marginTop: '12px', fontSize: '12px', color: '#64748B' }}>
                  💡 Drag to rotate | Right-click to pan | Scroll to zoom
                </div>
              )}
            </>
          )}
        </div>

        {/* Panel 4: Regulatory Doc */}
        <div style={{ background: '#111827', borderRadius: '12px', padding: '2rem', border: '1px solid #1E293B', marginBottom: '32px' }}>
          <h3 style={{ color: '#0D9E75', marginBottom: '1rem', marginTop: 0 }}>FDA IND Pre-Submission Summary</h3>
          {result.regulatory_doc ? (
            <ReactMarkdown
              components={{
                h1: ({ children }) => <h2 style={{ color: 'white', marginTop: '1.5rem' }}>{children}</h2>,
                h2: ({ children }) => <h3 style={{ color: '#94A3B8', marginTop: '1rem' }}>{children}</h3>,
                p: ({ children }) => <p style={{ color: '#CBD5E1', lineHeight: 1.7 }}>{children}</p>,
                strong: ({ children }) => <strong style={{ color: 'white' }}>{children}</strong>,
                ul: ({ children }) => <ul style={{ color: '#CBD5E1', paddingLeft: '1.5rem', lineHeight: 1.7 }}>{children}</ul>,
                li: ({ children }) => <li style={{ marginBottom: '0.5rem' }}>{children}</li>
              }}
            >
              {result.regulatory_doc}
            </ReactMarkdown>
          ) : (
            <div style={{ color: '#64748B' }}>No document generated.</div>
          )}
        </div>

        <div style={{ textAlign: 'center', paddingBottom: '48px' }}>
          <button onClick={() => navigate('/')} style={{ background: '#0D9E75', color: 'white', padding: '12px 32px', borderRadius: '8px', fontSize: '15px', fontWeight: 600, border: 'none', cursor: 'pointer' }}>
            Start New Discovery
          </button>
        </div>
      </div>
    </div>
  );
}