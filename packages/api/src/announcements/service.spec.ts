import {
  hasActiveAnnouncements,
  getActiveAnnouncements,
  isConfiguredAnnouncement,
} from './service';

const now = new Date('2026-12-14T12:00:00Z');
const item = { id: 'a', title: 'A', content: '**a**' };

describe('getActiveAnnouncements', () => {
  it('is off when nothing is configured', () => {
    expect(getActiveAnnouncements(undefined, now)).toEqual([]);
    expect(getActiveAnnouncements([], now)).toEqual([]);
    expect(hasActiveAnnouncements(undefined, now)).toBe(false);
  });

  it('keeps config order and returns only client fields', () => {
    const result = getActiveAnnouncements(
      [
        { ...item, id: 'b', startDate: '2026-12-01', buttonText: 'OK' },
        { ...item, endDate: '2027-01-01T00:00:00Z' },
      ],
      now,
    );
    expect(result).toEqual([
      { id: 'b', title: 'A', content: '**a**', buttonText: 'OK' },
      { id: 'a', title: 'A', content: '**a**' },
    ]);
  });

  it('honors the window: start inclusive, end exclusive', () => {
    const at = (startDate?: string, endDate?: string) =>
      getActiveAnnouncements([{ ...item, startDate, endDate }], now).length;
    expect(at('2026-12-14T12:00:00Z')).toBe(1);
    expect(at('2026-12-15')).toBe(0);
    expect(at(undefined, '2026-12-14T12:00:00Z')).toBe(0);
    expect(at(undefined, '2026-12-14')).toBe(0);
    expect(at('2026-12-14T11:00:00-05:00')).toBe(0);
    expect(hasActiveAnnouncements([{ ...item, endDate: '2026-12-01' }], now)).toBe(false);
  });

  it('skips entries missing required fields', () => {
    expect(getActiveAnnouncements([{ id: 'x', title: 'X' }], now)).toEqual([]);
  });
});

describe('isConfiguredAnnouncement', () => {
  it('matches configured ids regardless of the window', () => {
    const configured = [{ ...item, endDate: '2026-01-01' }];
    expect(isConfiguredAnnouncement(configured, 'a')).toBe(true);
    expect(isConfiguredAnnouncement(configured, 'b')).toBe(false);
    expect(isConfiguredAnnouncement(undefined, 'a')).toBe(false);
  });
});
