import { useCallback, useEffect, useState } from 'react';
import { listFriendships, type Friendship } from './api';

export function useFriends(me: string | null) {
  const [list, setList] = useState<Friendship[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!me) { setList([]); return; }
    setLoading(true);
    try { setList(await listFriendships(me)); setError(''); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [me]);

  useEffect(() => { reload(); }, [reload]);

  const friends = list.filter((f) => f.status === 'accepted');
  const incoming = list.filter((f) => f.status === 'pending' && f.addressee === me);
  const outgoing = list.filter((f) => f.status === 'pending' && f.requester === me);
  const blocked = list.filter((f) => f.status === 'blocked' && f.blocked_by === me);
  const withUser = (id: string) => list.find((f) => f.other.id === id);

  return { list, friends, incoming, outgoing, blocked, withUser, reload, loading, error };
}
export type FriendsState = ReturnType<typeof useFriends>;
