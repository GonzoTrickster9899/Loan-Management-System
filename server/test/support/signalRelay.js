// Loaded with `node --require` by tests that start the server in another process. Windows
// cannot send SIGINT or SIGTERM to another process, so the test sends a message and the
// server raises the signal itself, which runs the same handler.
process.on('message', (message) => {
  if (message?.signal) process.emit(message.signal, message.signal);
});

// Without this, the open message channel would keep the process alive after shutdown.
process.channel?.unref();
