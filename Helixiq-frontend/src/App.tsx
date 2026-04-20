import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import InputScreen   from './screens/InputScreen';
import PipelineScreen from './screens/PipelineScreen';
import ResultsScreen  from './screens/ResultsScreen';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path='/'           element={<InputScreen />} />
        <Route path='/pipeline/:runId' element={<PipelineScreen />} />
        <Route path='/results/:runId'  element={<ResultsScreen />} />
        <Route path='*'           element={<Navigate to='/' />} />
      </Routes>
    </BrowserRouter>
  );
}
