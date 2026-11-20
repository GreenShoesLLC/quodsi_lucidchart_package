// tests/model/pageBuilder.unmappedBlocks.test.ts
//
// An unmapped block (title, text box, plain shape) is ordinary diagram
// content. The builder walks every block on every rebuild and used to warn
// "No type info found for block <id>" for each one, which filled Lucid's
// developer-portal error report (2026-11). It now skips them quietly.

import { StorageAdapter } from '../../src/core/StorageAdapter';
import { ModelDefinitionPageBuilder } from '../../src/core/ModelDefinitionPageBuilder';
import { LucidElementFactory } from '../../src/services/LucidElementFactory';
import { makeFakePage, makeFakeBlock, addBlock } from '../helpers/fakeProxies';
import { configureLogger, resetLoggerForTests } from '@quodsi/lucid-shared';

type Rec = { level: string; namespace: string; message: string };

afterEach(() => resetLoggerForTests());

it('building a page with plain, unmapped blocks logs nothing at warn or error', () => {
  const records: Rec[] = [];
  resetLoggerForTests();
  configureLogger({ level: 'trace', sinks: [{ write: (r: any) => records.push(r) }] });

  const sa = new StorageAdapter();
  const page = makeFakePage('p');
  addBlock(page, makeFakeBlock('title-text'));
  addBlock(page, makeFakeBlock('plain-rect'));

  const def = new ModelDefinitionPageBuilder(sa, new LucidElementFactory(sa)).buildFromConvertedPage(page);
  expect(def).not.toBeNull();

  const loud = records.filter(
    (r) => r.namespace === 'ModelDefinitionPageBuilder' && (r.level === 'error' || r.level === 'warn'),
  );
  expect(loud).toEqual([]);
});
