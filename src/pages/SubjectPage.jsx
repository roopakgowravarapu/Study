import { useParams } from 'react-router-dom';
import SubjectExplorer from '../components/SubjectExplorer';

export default function SubjectPage() {
  const { subjectId } = useParams();
  return <SubjectExplorer subjectId={subjectId} />;
}
