/**
 * Preloaded into the embedded server's process. The channel to the desktop app
 * closes when the app ends, however it ended; without this a crash of the app
 * would leave the server running and holding the port the next start needs.
 */
process.on("disconnect", () => process.exit(0));
// Listening keeps the channel, and so the process, alive; the server decides that.
process.channel?.unref();
