import { daysUntilPurge, formatPurgeDate, isPurgeOverdue } from '../deletion';

describe('deletion date helpers', () => {
  it('formats the purge date', () => {
    expect(formatPurgeDate('2027-01-09T12:00:00', 'en-US')).toBe('January 9, 2027');
  });

  it('returns the input for an invalid date', () => {
    expect(formatPurgeDate('not-a-date')).toBe('not-a-date');
  });

  it('counts whole days remaining and clamps at zero', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(daysUntilPurge('2027-01-09T12:00:00.000Z', now)).toBe(30);
    expect(daysUntilPurge('2026-12-01T12:00:00.000Z', now)).toBe(0);
  });

  it('detects an overdue purge', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(isPurgeOverdue('2026-12-10T12:00:00.000Z', now)).toBe(true);
    expect(isPurgeOverdue('2026-12-11T12:00:00.000Z', now)).toBe(false);
  });
});
