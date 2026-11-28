// Team C (L2 Service): Enforces the legal application state transition table.
// Rejects any invalid transition with a STATE_CONFLICT (409) error.
import { ApplicationState, VALID_TRANSITIONS } from '../../../shared/src/commonEnvelope';
import { StateConflictError } from '../../../shared/src/errorEnvelope';

export class StateMachine {
  isValidTransition(from: string, to: string): boolean {
    const allowed = VALID_TRANSITIONS[from as ApplicationState];
    return Array.isArray(allowed) && allowed.includes(to as ApplicationState);
  }

  assertTransition(from: string, to: string): void {
    if (!this.isValidTransition(from, to)) {
      throw new StateConflictError(from, to);
    }
  }

  allowedNext(state: string): readonly ApplicationState[] {
    return VALID_TRANSITIONS[state as ApplicationState] || [];
  }

  isTerminal(state: string): boolean {
    return this.allowedNext(state).length === 0;
  }
}

export const stateMachine = new StateMachine();
