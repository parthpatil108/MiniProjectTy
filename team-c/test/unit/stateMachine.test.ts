import { APPLICATION_STATES, VALID_TRANSITIONS } from '../../../shared/src/commonEnvelope';
import { StateConflictError } from '../../../shared/src/errorEnvelope';
import { stateMachine } from '../../src/services/stateMachine';

describe('Application StateMachine (doc 01 §1.4)', () => {
  test('permits every documented legal transition and rejects illegal transitions with STATE_CONFLICT', () => {
    for (const [from, targets] of Object.entries(VALID_TRANSITIONS)) {
      for (const to of targets) {
        expect(stateMachine.isValidTransition(from, to)).toBe(true);
      }
    }

    expect(() =>
      stateMachine.assertTransition(APPLICATION_STATES.APPLIED, APPLICATION_STATES.OFFER_ISSUED),
    ).toThrow(StateConflictError);
    expect(() =>
      stateMachine.assertTransition(APPLICATION_STATES.WITHDRAWN, APPLICATION_STATES.SHORTLISTED),
    ).toThrow(StateConflictError);
    expect(stateMachine.isTerminal(APPLICATION_STATES.EXPIRED)).toBe(true);
  });
});
