import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppSplash } from './AppSplash';
import { WebFrame } from './WebFrame';
import { DeletionPendingScreen } from '../screens/DeletionPendingScreen';
import { useDeletion } from '../context/DeletionContext';

export function DeletionGate({ children }: { children: React.ReactNode }) {
  const { loading, request } = useDeletion();

  if (loading) {
    return (
      <WebFrame>
        <AppSplash />
      </WebFrame>
    );
  }

  if (request?.status === 'pending') {
    return (
      <WebFrame>
        <SafeAreaProvider>
          <DeletionPendingScreen />
        </SafeAreaProvider>
      </WebFrame>
    );
  }

  return <>{children}</>;
}
