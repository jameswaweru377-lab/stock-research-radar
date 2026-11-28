import { renderToStaticMarkup } from 'react-dom/server';
import { describe,expect,it } from 'vitest';
import { ContributionCalculator } from './contribution-calculator';
describe('Contribution planning',()=>{it('uses a transparent KES contribution and requires a manual exchange rate',()=>{const html=renderToStaticMarkup(<ContributionCalculator/>);expect(html).toContain('10000');expect(html).toContain('KES per USD');expect(html).toContain('Enter your actual exchange rate');expect(html).not.toContain('Current exchange rate');})});
