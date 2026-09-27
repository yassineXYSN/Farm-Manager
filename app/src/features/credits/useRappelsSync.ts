import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { readPermission, requestPermission, syncRappels } from './notifications';
import { parametresKeys, useOpenCredits, useRappelSettings } from './queries';
import { planifierRappels } from './rappels';

const permissionKey = [...parametresKeys.all, 'permission'] as const;

/**
 * Whether reminders may show. Read again whenever the app comes back to the
 * front: he may have allowed them in the phone's settings meanwhile.
 */
export function useNotificationPermission() {
  const query = useQuery({ queryKey: permissionKey, queryFn: readPermission });
  const { refetch } = query;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refetch();
      }
    });
    return () => subscription.remove();
  }, [refetch]);
  return query;
}

/** Asks Android for the permission; the answer refreshes everything that depends on it. */
export function useAskNotificationPermission() {
  const client = useQueryClient();
  return useCallback(async () => {
    const permission = await requestPermission();
    client.setQueryData(permissionKey, permission);
    return permission;
  }, [client]);
}

/**
 * Mounted once for the whole app: keeps the phone's scheduled reminders equal
 * to what the open credits and the settings call for. Every credit, sale or
 * purchase change re-reads the credits, which reschedules everything.
 */
export function useRappelsSync(): void {
  const credits = useOpenCredits();
  const settings = useRappelSettings();
  const permission = useNotificationPermission();
  const askPermission = useAskNotificationPermission();
  const asked = useRef(false);

  useEffect(() => {
    if (!credits.data || !settings.data || !permission.data) {
      return;
    }
    const rappels = planifierRappels(credits.data, settings.data, new Date());
    if (permission.data.status === 'undetermined') {
      // Asked the first time there is something to remind him of, wherever it was entered.
      if (rappels.length > 0 && !asked.current) {
        asked.current = true;
        void askPermission();
      }
      return;
    }
    if (permission.data.status === 'granted') {
      syncRappels(rappels).catch((error: unknown) => console.warn('Rappels non programmés', error));
    }
  }, [credits.data, settings.data, permission.data, askPermission]);
}
