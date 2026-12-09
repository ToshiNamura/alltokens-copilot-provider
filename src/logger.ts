import vscode from 'vscode';

let channel: vscode.LogOutputChannel | undefined;

function getChannel(): vscode.LogOutputChannel {
	if (!channel) {
		channel = vscode.window.createOutputChannel('AllTokens', { log: true });
	}
	return channel;
}

function format(args: readonly unknown[]): string {
	return args
		.map(arg => {
			if (typeof arg === 'string') {
				return arg;
			}
			if (arg instanceof Error) {
				return arg.stack ?? arg.message;
			}
			try {
				return JSON.stringify(arg);
			} catch {
				return String(arg);
			}
		})
		.join(' ');
}

export const logger = {
	info: (...args: unknown[]): void => getChannel().info(format(args)),
	warn: (...args: unknown[]): void => getChannel().warn(format(args)),
	error: (...args: unknown[]): void => getChannel().error(format(args)),
	debug: (...args: unknown[]): void => getChannel().debug(format(args)),
	show: (): void => getChannel().show(),
	dispose: (): void => {
		channel?.dispose();
		channel = undefined;
	},
};
