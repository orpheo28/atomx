// What check tells the agent to do next (next_step). It points to a firm request only when a connected factory can
// build the board; when none can, it says so and points to quote for an estimate. When the server does not know
// (factoriesForBoard null), the firm request is made conditional on what quote returns.
import { CONSENT_TEXT_EN } from './terms.ts';

export interface CheckNextStepInput {
  status: 'queued' | 'analyzing' | 'checked' | 'failed';
  /** KiCad's install instructions when KiCad is missing where the server runs; null when it was found. */
  kicadMissing: string | null;
  /** Blocking questions of the check. */
  blocking: number;
  /** Whether the pre-order checks have findings of severity error or warning. */
  preOrderFindings: boolean;
  /** Connected factories that can build this board: 0 none, a number, or null when the server does not know. */
  factoriesForBoard: number | null;
}

export function checkNextStep(o: CheckNextStepInput): string {
  if (o.kicadMissing) return `Tell the user that KiCad is not installed where this server runs: ${o.kicadMissing} Then call check again.`;
  if (o.status === 'failed') return 'The project could not be read: see error. Fix it and call check again.';
  if (o.status !== 'checked') return 'The analysis is still running: call track with this check_id in a few seconds; once its status is checked, its check_result field holds this full result.';
  const show = `Show the user the red and orange lines and the questions${o.blocking ? ` (${o.blocking} blocking)` : ''}${o.preOrderFindings ? ', and the pre-order checks of severity error or warning (each says its source and whether it is verified, calculated or assumed)' : ''}.`;
  const firm = `ask the user for this consent: "${CONSENT_TEXT_EN}" Then call quote with request_firm: true, this check_id, the quantity, the delivery country, contact_name, the answers (question id -> answer; the proposed answer when the user accepts it) and consent_files_to_factories.`;
  if (o.factoriesForBoard === 0) {
    return `${show} No connected factory can build this board today: tell the user so. Call quote with this check_id and the quantity for an estimate only, and do not send a firm request: no factory would answer it.`;
  }
  if (o.factoriesForBoard == null) {
    return `${show} Then call quote with this check_id and the quantity: it gives each connected factory's price now and how firm it is. Only if quote returns at least one factory that can build the board, and the user wants a firm price, ${firm} If quote says no factory is connected, tell the user that only an estimate is possible today.`;
  }
  return `${show} Then call quote with this check_id and the quantity for the price now. For a firm price, ${firm}`;
}
