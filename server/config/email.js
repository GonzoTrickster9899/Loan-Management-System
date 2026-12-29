const nodemailer = require('nodemailer');
const { env } = require('./env');
const { logger } = require('./logger');

const getTransportName = () => env.EMAIL_TRANSPORT || (env.NODE_ENV === 'development' ? 'console' : 'smtp');

const createTransporter = () => {
  if (getTransportName() === 'console') {
    // Print the email instead of sending it, so its links can be opened during development
    return {
      sendMail: async ({ to, subject, text }) => {
        logger.info({ to, subject, body: text || '(HTML email)' }, '[email:console] Email printed, not sent');
        return { messageId: 'dev-' + Date.now() };
      },
    };
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT, 10),
    secure: process.env.SMTP_PORT === '465',
    // Mailpit and other local SMTP servers need no login
    ...(process.env.SMTP_USER && {
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    }),
  });
};

const sendEmail = async ({ to, subject, html, text }) => {
  const transporter = createTransporter();

  const mailOptions = {
    from: `"${process.env.EMAIL_FROM_NAME}" <${process.env.EMAIL_FROM}>`,
    to,
    subject,
    html,
    text,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info({ messageId: info.messageId }, '[email] Sent');
    return info;
  } catch (error) {
    logger.error({ err: error }, '[email] Send failed');
    throw new Error('Email could not be sent');
  }
};

module.exports = { sendEmail };
