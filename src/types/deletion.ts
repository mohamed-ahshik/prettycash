export interface DeletionRequest {
  userId: string;
  requestedAt: string;
  purgeAfter: string;
  requestedVia: 'app' | 'web';
  status: 'pending' | 'cancelled';
}
