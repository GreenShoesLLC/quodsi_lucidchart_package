// tests/messaging/messageRouter.closedPanelLogging.test.ts
//
// A closed panel is not an error. Every broadcast (auth status,
// entitlements, simulation status) visits every channel role, and
// ensureChannelHasPanel used to log "Could not recover panel for <role>" at
// error level for each closed one. Production ships at warn, so Lucid's
// developer-portal error report filled with it (2026-11). The message still
// queues for the closed panel; only the log level changed.

jest.mock('../../src/core/messaging/handlers', () => ({
  MessageHandlers: { handleMessage: jest.fn(() => false) },
}));
jest.mock('../../src/core/messaging/handlers/authHandler', () => ({
  AuthHandler: { ensureAuthChecked: jest.fn() },
}));

import { configureLogger, resetLoggerForTests, EnvelopeMessageType } from '@quodsi/lucid-shared';
import { MessageRouter } from '../../src/core/messaging/MessageRouter';

type Rec = { level: string; namespace: string; message: string };
let records: Rec[];

beforeEach(() => {
  records = [];
  resetLoggerForTests();
  configureLogger({ level: 'trace', sinks: [{ write: (r: any) => records.push(r) }] });
});

afterAll(() => resetLoggerForTests());

it('a broadcast with every panel closed logs nothing at warn or error, and still queues', () => {
  const router = MessageRouter.getInstance();
  router.send('broadcast', {
    id: 'm1',
    type: EnvelopeMessageType.AUTH_STATUS,
    source: 'host',
    target: 'broadcast',
    version: '1.0',
    data: {},
  } as any);

  const loud = records.filter((r) => r.level === 'error' || r.level === 'warn');
  expect(loud).toEqual([]);

  const cm = router.getChannelManager();
  for (const role of cm.getAllRoles()) {
    expect(cm.getChannel(role)!.queue.some((m) => m.type === EnvelopeMessageType.AUTH_STATUS)).toBe(true);
  }
});
