import React from 'react';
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

  if (request) {
    return (
      <WebFrame>
        <DeletionPendingScreen />
      </WebFrame>
    );
  }

  return <>{children}</>;
}
