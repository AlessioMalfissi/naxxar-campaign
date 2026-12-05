import { HttpError } from './http-error.js';

// Update both values whenever the published privacy policy changes. The version is stored on
// accounts created after the acknowledgment is introduced, so it is possible to tell which policy
// a person accepted.
export const PRIVACY_POLICY_VERSION = '2026-12-04';
export const PRIVACY_POLICY_EFFECTIVE_DATE = '4 December 2026';

export const requirePrivacyAcknowledgment = (body) => {
    if (body?.privacyAccepted !== true) {
        throw new HttpError(400, 'Please confirm that you have read the Privacy Policy.');
    }
};
