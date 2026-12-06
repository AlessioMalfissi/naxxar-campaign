import { createRequire } from 'node:module';

import nodemailer from 'nodemailer';

const require = createRequire(import.meta.url);
// Nodemailer parses URL strings internally but discards extra options when a URL is passed.
// Parse first so the connection timeouts below are preserved.
const { parseConnectionUrl } = require('nodemailer/lib/shared');

const SMTP_TIMEOUTS = {
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000
};

const sendOrLog = async ({ transport, nodeEnv, message, log }) => {
    if (transport === null) {
        if (nodeEnv === 'production') {
            throw new Error('SMTP is not configured.');
        }

        console.info(log);
        return;
    }

    await transport.sendMail(message);
};

export const createMailer = ({ smtpUrl = null, mailFrom, nodeEnv = 'development' }) => {
    const transport =
        smtpUrl === null || smtpUrl === ''
            ? null
            : nodemailer.createTransport({
                  ...parseConnectionUrl(smtpUrl),
                  ...SMTP_TIMEOUTS
              });

    return {
        async sendPasswordReset({ to, resetUrl }) {
            await sendOrLog({
                transport,
                nodeEnv,
                log: `[dev] Password reset link for ${to}: ${resetUrl}`,
                message: {
                    from: mailFrom,
                    to,
                    subject: 'Reset your Lore Codex password',
                    text: `Someone asked to reset the Lore Codex password for this address. Open the link below within an hour to choose a new one:\n\n${resetUrl}\n\nIf this was not you, you can ignore this message.`
                }
            });
        },

        async sendEmailConfirmation({ to, confirmUrl }) {
            await sendOrLog({
                transport,
                nodeEnv,
                log: `[dev] Email confirmation link for ${to}: ${confirmUrl}`,
                message: {
                    from: mailFrom,
                    to,
                    subject: 'Confirm your Lore Codex email',
                    text: `Confirm this address to finish creating your Lore Codex account. Open the link below within 24 hours:\n\n${confirmUrl}\n\nIf you did not create this account, you can ignore this message.`
                }
            });
        },

        async sendEmailChangeConfirmation({ to, confirmUrl }) {
            await sendOrLog({
                transport,
                nodeEnv,
                log: `[dev] Email change confirmation link for ${to}: ${confirmUrl}`,
                message: {
                    from: mailFrom,
                    to,
                    subject: 'Confirm your new Lore Codex email',
                    text: `Confirm this address to use it for your Lore Codex account. Open the link below within 24 hours:\n\n${confirmUrl}\n\nUntil you confirm, your current email address remains active.`
                }
            });
        }
    };
};
