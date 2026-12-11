import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {LunaScorecardView} from './luna-scorecard';
import {gradeLunaReviews} from '../lib/studio/luna-scorecard';

describe('Luna scorecard view',()=>{
 it('shows nothing before it is asked',()=>{
  expect(renderToStaticMarkup(<LunaScorecardView state="idle"/>)).toBe('');
 });
 it('says plainly what the figure means and what it does not',()=>{
  const html=renderToStaticMarkup(<LunaScorecardView state={{status:'ready',history:'recent',scorecard:gradeLunaReviews([],{})}}/>);
  expect(html).toContain('not enough data');
  expect(html).toContain('does not check whether Luna');
  expect(html).toContain('latest 20 reviews only');
 });
 it('explains when the scorecard is unavailable',()=>{
  expect(renderToStaticMarkup(<LunaScorecardView state={{status:'unavailable'}}/>)).toContain('could not be worked out');
 });
});
