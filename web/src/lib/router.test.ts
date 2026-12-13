import { describe, expect, it } from 'vitest';
import { handles } from './router';

const SITE_EXCLUDE = ['/mages', '/legacy', '/preview', '/styleguide', '/api'];

describe('router link handling', () => {
  it('routes public-site pages in-app', () => {
    for (const p of ['/', '/2027', '/regulations', '/organization/members', '/contestants/practice']) {
      expect(handles(p, '/', SITE_EXCLUDE), p).toBe(true);
    }
  });

  it('leaves other apps to the browser (regression: "Mages" link showed the site 404)', () => {
    for (const p of ['/mages', '/mages/', '/mages/lesson/x', '/legacy/ai/p1-w1-d1.html', '/preview/', '/api/me']) {
      expect(handles(p, '/', SITE_EXCLUDE), p).toBe(false);
    }
    expect(handles('/magesty', '/', SITE_EXCLUDE)).toBe(true); // prefix match is per path segment
  });

  it('keeps the Mages router inside its base', () => {
    expect(handles('/mages/problems', '/mages/')).toBe(true);
    expect(handles('/mages', '/mages/')).toBe(true);
    expect(handles('/', '/mages/')).toBe(false);
    expect(handles('/regulations', '/mages/')).toBe(false);
  });
});
