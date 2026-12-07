import initCache from '@/common/cache';

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test('entries expire after their lifetime', () => {
  const cache = initCache({ lifetime: 1000 });
  cache.put('a', 1);
  cache.put('b', 2, 5000);
  jest.advanceTimersByTime(2100); // lifetime + OVERRUN
  expect(cache.has('a')).toBe(false);
  expect(cache.has('b')).toBe(true);
  jest.advanceTimersByTime(4000);
  expect(cache.has('b')).toBe(false);
  cache.destroy();
});

test('get() and hit() postpone the expiry', () => {
  const cache = initCache({ lifetime: 1000 });
  cache.put('a', 1);
  cache.put('b', 2);
  cache.put('c', 3);
  jest.advanceTimersByTime(1500); // before the first trim() at 1000 + OVERRUN
  expect(cache.get('a')).toBe(1);
  cache.hit('b', 3000);
  jest.advanceTimersByTime(600);
  expect(cache.has('a')).toBe(true);
  expect(cache.has('b')).toBe(true);
  expect(cache.has('c')).toBe(false);
  jest.advanceTimersByTime(1500);
  expect(cache.has('a')).toBe(false);
  expect(cache.has('b')).toBe(true);
  jest.advanceTimersByTime(2000);
  expect(cache.has('b')).toBe(false);
  cache.destroy();
});
