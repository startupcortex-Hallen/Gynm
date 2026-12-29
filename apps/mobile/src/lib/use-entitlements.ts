import { useCallback, useEffect, useState } from 'react';
import type { Entitlements } from '@vetor/core';
import { useAuth } from '@/providers';
import { getMyEntitlements } from './billing';

export function useEntitlements() {
  const { user } = useAuth();
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    if (!user) { setEntitlements(null); setLoading(false); return; }
    setLoading(true);
    try { setEntitlements(await getMyEntitlements(user.id)); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { entitlements, loading, refresh };
}
