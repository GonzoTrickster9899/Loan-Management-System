const nodemailer = require('nodemailer');
const { sendEmail } = require('../config/email');
const { runNode } = require('./support/processes');

const message = { to: 'maria@example.com', subject: 'Verify your email', html: '<p>Hi</p>', text: 'Visit /x' };

describe('sendEmail over SMTP', () => {
  let transportOptions;
  let sendMail;

  beforeEach(() => {
    sendMail = vi.fn().mockResolvedValue({ messageId: 'id-1' });
    vi.spyOn(nodemailer, 'createTransport').mockImplementation((options) => {
      transportOptions = options;
      return { sendMail };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('sends from the configured address', async () => {
    await sendEmail(message);

    expect(sendMail).toHaveBeenCalledWith({ ...message, from: '"LoanVault Tests" <noreply@example.com>' });
  });

  it('logs in only when SMTP_USER is set, so Mailpit works without credentials', async () => {
    vi.stubEnv('SMTP_USER', '');
    await sendEmail(message);
    expect(transportOptions).not.toHaveProperty('auth');

    vi.stubEnv('SMTP_USER', 'mailer');
    vi.stubEnv('SMTP_PASS', 'app-password');
    await sendEmail(message);
    expect(transportOptions.auth).toEqual({ user: 'mailer', pass: 'app-password' });
  });

  it('reports a failed send', async () => {
    sendMail.mockRejectedValue(new Error('Connection refused'));

    await expect(sendEmail(message)).rejects.toThrow('Email could not be sent');
  });
});

describe('console email transport', () => {
  // The transport is chosen from the validated environment when the app loads, so these
  // run in a separate Node process.
  const sendInProcess = (env) =>
    runNode(
      [
        '-e',
        "require('./config/email').sendEmail({ to: 'maria@example.com', subject: 'Verify your email', text: 'Open http://localhost:5173/verify-email/abc' })",
      ],
      { env }
    );

  it('prints the email instead of sending it in development', async () => {
    // Empty values select the defaults, as when the variables are not set at all.
    const result = await sendInProcess({ NODE_ENV: 'development', EMAIL_TRANSPORT: '', LOG_LEVEL: '' });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('[email:console] Email printed, not sent');
    expect(result.stdout).toContain('http://localhost:5173/verify-email/abc');
  });

  it('can be chosen outside development with EMAIL_TRANSPORT=console', async () => {
    const result = await sendInProcess({ NODE_ENV: 'test', EMAIL_TRANSPORT: 'console', LOG_LEVEL: 'info' });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('verify-email/abc');
  });
});
