import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clearPreviewSessionUrl,
  isLocalPreviewHost,
  previewSessionFrom,
  previewSessionUrl,
} from '../preview-session.ts';

test('preview sessions only resolve on localhost', () => {
  assert.equal(isLocalPreviewHost('localhost'), true);
  assert.equal(isLocalPreviewHost('127.0.0.1'), true);
  assert.equal(isLocalPreviewHost('sol.changuito.me'), false);
  assert.equal(previewSessionFrom('previewSession=real', 'sol.changuito.me'), null);
  assert.equal(previewSessionFrom('?previewSession=real', 'localhost'), 'real');
  assert.equal(previewSessionFrom('previewSession=test', '127.0.0.1'), 'test');
  assert.equal(previewSessionFrom('previewSession=other', 'localhost'), null);
  assert.equal(previewSessionUrl('real', '/'), '/?previewSession=real');
  assert.equal(clearPreviewSessionUrl('/?previewSession=test'), '/');
});
