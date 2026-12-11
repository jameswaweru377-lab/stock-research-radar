import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {LunaStockNotesView} from './luna-stock-notes';

const note={key:'a',headline:'MU raises guidance',source:'Alpaca News',publishedAt:'2026-12-10T12:00:00Z',generatedAt:'2026-12-10T13:00:00Z',kind:'news' as const,impact:'Higher demand',risk:'Cycle turn',question:'Is supply rising?'};
describe('AI review on stock pages',()=>{
 it('labels Luna reviews as AI drafts with their source',()=>{
  const html=renderToStaticMarkup(<LunaStockNotesView symbol="MU" state={{status:'ready',notes:[note]}}/>);
  expect(html).toContain('AI review');
  expect(html).toContain('not verified facts');
  expect(html).toContain('Higher demand');
  expect(html).toContain('Evidence source: Alpaca News');
 });
 it('says when the stock has no recent review',()=>{
  expect(renderToStaticMarkup(<LunaStockNotesView symbol="MU" state={{status:'ready',notes:[]}}/>)).toContain('has not reviewed MU recently');
 });
 it('stays hidden while loading or when Luna is off',()=>{
  expect(renderToStaticMarkup(<LunaStockNotesView symbol="MU" state={{status:'loading',notes:[]}}/>)).toBe('');
  expect(renderToStaticMarkup(<LunaStockNotesView symbol="MU" state={{status:'disabled',notes:[]}}/>)).toBe('');
 });
});
