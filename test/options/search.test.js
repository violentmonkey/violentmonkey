import { createSearchRules, performSearch } from '@/options/views/tab-installed/search';

test('createSearchRules', () => {
  expect(createSearchRules('')).toMatchSnapshot();
  expect(createSearchRules('#a #b !#c hello "Case" Case "case" no-case')).toMatchSnapshot();
  expect(createSearchRules('#a-b #b name:hello world')).toMatchSnapshot();
  expect(createSearchRules('#a.b #b name:"hello world"')).toMatchSnapshot();
  expect(createSearchRules('#a.b #b name+re:"hello world"')).toMatchSnapshot();
  expect(createSearchRules('#a.b #b !name+re:"hello world"')).toMatchSnapshot();
  expect(createSearchRules('"#a.b" !"#b"')).toMatchSnapshot();
  expect(createSearchRules(String.raw`/\d+\D+/ code:/\d+\D+/u /not regexp/`)).toMatchSnapshot();
  expect(createSearchRules('foobar re:foobar name+re:foobar code+re:foobar')).toMatchSnapshot();
});

test('createSearchRules unescapes doubled quotes inside quoted text', () => {
  const parse = search => createSearchRules(search).tokens.map(t => t.parsed);
  expect(parse(`'it''s'`)).toEqual([`it's`]);
  expect(parse(`"say ""hi"""`)).toEqual([`say "hi"`]);
  expect(parse(`name:"a""b" 'x''y'`)).toEqual([`a"b`, `x'y`]);
  expect(createSearchRules(`"say ""hi"""`).rules[0].re.test('say "hi"')).toBe(true);
});

test('performSearch does not repeat text when a match lies inside another', () => {
  const script = { $cache: { name: 'My Userscript', desc: '', code: '' } };
  performSearch([script], createSearchRules('userscript ser').rules);
  const { marks } = script.$cache;
  expect(marks.map(([mark, prev]) => [prev, mark])).toEqual([['My ', 'Userscript']]);
  expect(marks.tail).toBe('');
});
