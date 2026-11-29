'use client';

import { uiCopy } from '../lib/ui-copy.ts';
import type { PreviewKind } from '../lib/preview-session.ts';
import { useLang } from './LangProvider';
import { Modal } from './Modal';

/**
 * The door out of a signed-out visit: live mode or test mode, then the
 * existing Pollar sign-in. On localhost a preview query can stand in for a
 * session so the chrome can be reviewed without an account.
 */
export function SignInChooser({
  showReal,
  onPick,
  onClose,
}: {
  /** From `real_mode_visible`. Off hides Real mode. */
  showReal: boolean;
  onPick: (kind: PreviewKind) => void;
  onClose: () => void;
}) {
  const copy = uiCopy(useLang()).wallet;
  return (
    <Modal title={copy.chooserTitle} onClose={onClose} testId="signin-chooser" className="signin-chooser">
      <div className="signin-choices">
        {showReal ? (
        <button
          type="button"
          className="signin-choice"
          data-testid="signin-real"
          onClick={() => onPick('real')}
        >
          <span className="signin-choice-title">{copy.modeReal}</span>
          <span className="signin-choice-lead">{copy.chooserRealLead}</span>
        </button>
        ) : null}
        <button
          type="button"
          className="signin-choice"
          data-testid="signin-test"
          onClick={() => onPick('test')}
        >
          <span className="signin-choice-title">{copy.modeTest}</span>
          <span className="signin-choice-lead">{copy.chooserTestLead}</span>
        </button>
      </div>
    </Modal>
  );
}
