import { daysUntilPurge, formatPurgeDate, isPurgeOverdue } from '../deletion';

describe('deletion date helpers', () => {
  it('formats the purge date', () => {
    expect(formatPurgeDate('2027-01-09T12:00:00', 'en-US')).toBe('January 9, 2027');
  });

  it('formats in en-US when the locale is omitted', () => {
    expect(formatPurgeDate('2027-01-09T12:00:00')).toBe('January 9, 2027');
  });

  it('formats the purge date in the requested timezone', () => {
    expect(formatPurgeDate('2027-01-09T00:00:00.000Z', 'en-US', 'UTC')).toBe(
      'January 9, 2027'
    );
    expect(
      formatPurgeDate('2027-01-09T00:00:00.000Z', 'en-US', 'America/Los_Angeles')
    ).toBe('January 8, 2027');
  });

  it('returns the input for an invalid date', () => {
    expect(formatPurgeDate('not-a-date')).toBe('not-a-date');
  });

  it('counts whole days remaining and clamps at zero', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(daysUntilPurge('2027-01-09T12:00:00.000Z', now)).toBe(30);
    expect(daysUntilPurge('2026-12-01T12:00:00.000Z', now)).toBe(0);
  });

  it('returns zero days for invalid input', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(daysUntilPurge('not-a-date', now)).toBe(0);
    expect(daysUntilPurge('2027-01-09T12:00:00.000Z', new Date('nope'))).toBe(0);
  });

  it('detects an overdue purge', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(isPurgeOverdue('2026-12-10T12:00:00.000Z', now)).toBe(true);
    expect(isPurgeOverdue('2026-12-11T12:00:00.000Z', now)).toBe(false);
  });

  it('is never overdue for an invalid deadline or clock', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(isPurgeOverdue('not-a-date', now)).toBe(false);
    expect(isPurgeOverdue('2027-01-09T12:00:00.000Z', new Date('nope'))).toBe(false);
  });
});
