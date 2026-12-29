const nodemailer = require('nodemailer');

const outbox = [];

// Replaces the SMTP transport, so every email the app sends is added to the outbox.
const captureEmails = () => {
  nodemailer.createTransport = () => ({
    sendMail: async (message) => {
      outbox.push(message);
      return { messageId: `test-${outbox.length}` };
    },
  });
};

const clearOutbox = () => {
  outbox.length = 0;
};

const lastEmailTo = (address) => outbox.findLast((message) => message.to === address);

// Returns the one-time token from a link in the email, such as /verify-email/<token>.
const getLinkToken = (message, page) => {
  const match = message?.text?.match(new RegExp(`/${page}/([a-f0-9]+)`));
  if (!match) throw new Error(`The email has no /${page}/ link: ${JSON.stringify(message?.subject)}`);
  return match[1];
};

module.exports = { outbox, captureEmails, clearOutbox, lastEmailTo, getLinkToken };
