import { useState, useCallback } from 'react';
import axios from 'axios';

export interface AgentEvent {
  agent: string;
  status: string;
  summary: string;
  payload?: any;
}

export function usePipelineStream() {
  const [runId, setRunId] = useState<string | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [isComplete, setIsComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startPipeline = async (target: string, mutation: string, indication: string) => {
    try {
      const res = await axios.post('http://localhost:8000/api/discover', {
        target, mutation, indication
      });
      const newRunId = res.data.run_id;
      setRunId(newRunId);
      setEvents([]);
      setIsComplete(false);
      setError(null);
      return newRunId;
    } catch (err: any) {
      setError(err.message);
      return null;
    }
  };

  const connectStream = useCallback((id: string) => {
    setRunId(id);
    const sse = new EventSource(`http://localhost:8000/api/discover/${id}/stream`);
    
    sse.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.status === 'complete') {
        setIsComplete(true);
        sse.close();
      } else if (data.status === 'failed') {
        setError(data.summary || 'Pipeline failed');
        sse.close();
      } else {
        setEvents(prev => [...prev, data]);
      }
    };

    sse.onerror = () => {
      setError('Connection to stream lost.');
      sse.close();
    };

    return () => sse.close();
  }, []);

  return { runId, events, isComplete, error, startPipeline, connectStream };
}
