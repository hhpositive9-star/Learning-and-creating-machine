// Regression guard for the 0.8.0 details-page Panel:
// React rejects a plain style object as an element type; every tab must build a tree
// whose types are only strings, functions or React.Fragment once library data has loaded.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const source = fs.readFileSync(here + 'lib/client.js', 'utf8');
const data = {
  root: 'D:/fake', exists: true, shelfCount: 3, groupCount: 2, cardCount: 7,
  wenkeCount: 2, likeCount: 1, diaryCount: 1, borrowCount: 2, diaryDir: 'D:/fake/20-日记',
  recent: [{ rel: '00-边表.tsv', mtime: '2026-12-25T07:21:26.475Z', bytes: 139942 }],
  groups: [{ path: '15-卡包/01', count: 4 }],
  kindCounts: [{ kind: '形卡', count: 2 }],
  notes: [{ area: '文科', rel: '笔记.md', mtime: '2026-12-24T10:00:00Z', bytes: 2048 }],
  diaries: [{ name: '2026-12-24.md', date: '2026-12-24', bytes: 1024 }],
};

function renderWith(tab, payload, extraState) {
  let patched = source.replace(/\bdata: null,(\s*)tab: "overview",/, (m, ws) =>
    'data: ' + JSON.stringify(payload) + ',' + ws + 'tab: ' + JSON.stringify(tab) + ','
  );
  if (patched === source) throw new Error('could not find LibraryPanel initial state');
  if (extraState && extraState.cardKind) {
    const reCardKind = /\n        cardKind: "",(\r?\n)        preview: null,/;
    if (!reCardKind.test(patched)) throw new Error('could not find cardKind initial state');
    patched = patched.replace(reCardKind, (m, eol) => '\n        cardKind: ' + JSON.stringify(extraState.cardKind) + ',' + eol + '        preview: null,');
  }
  let Panel;
  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      if (typeof type === 'function') return type(props || {});
      if (typeof type !== 'string' && typeof type !== 'symbol') {
        throw new Error('Invalid element type: ' + Object.prototype.toString.call(type));
      }
      return { type: String(type), props: props || {}, children };
    },
    useState(init) { return [typeof init === 'function' ? init() : init, () => {}]; },
    useEffect() {},
  };
  const ctx = {
    window: { __ModuleLoader__: { load({ factory }) {
      const exp = factory((name) => { if (name === 'react') return React; throw new Error('unknown require ' + name); });
      exp.apply({ get: () => ({ inject: (k, fn) => fn(), register: (opt, comp) => { Panel = comp; } }) });
    } } },
    console, JSON,
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(patched, ctx);
  if (typeof Panel !== 'function') throw new Error('Panel not registered');
  return JSON.stringify(Panel()).length;
}

let pass = 0, total = 0;
for (const tab of ['overview', 'cards', 'notes', 'diaries']) {
  total++;
  const n = renderWith(tab, data);
  if (!(n > 100)) throw new Error('empty render for tab ' + tab);
  pass++;
}
total++; renderWith('overview', { exists: false, root: 'D:/missing' }); pass++;
total++; renderWith('overview', { exists: true }); pass++;
total++; const nf = renderWith('cards', data, { cardKind: '形卡' }); if (!(nf > 100)) throw new Error('empty filtered render'); pass++;
console.log('test-client-panel: ' + pass + '/' + total + ' OK');
