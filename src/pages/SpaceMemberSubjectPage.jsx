import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SubjectExplorer from '../components/SubjectExplorer';
import { getSpaceDetails } from '../services/spacesService';
import { supabase } from '../supabase/client';

export default function SpaceMemberSubjectPage() {
  const { spaceId, memberId, subjectId } = useParams();
  const [space, setSpace] = useState(null);
  const [member, setMember] = useState(null);

  useEffect(() => {
    getSpaceDetails(spaceId).then(setSpace).catch(() => {});
    supabase
      .from('profiles')
      .select('id, username, nickname')
      .eq('id', memberId)
      .single()
      .then(({ data }) => setMember(data));
  }, [spaceId, memberId]);

  return (
    <SubjectExplorer
      subjectId={subjectId}
      spaceContext={space}
      memberContext={member}
    />
  );
}
