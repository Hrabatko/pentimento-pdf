// Requests of the page to the program. Only the app's own page may send them
// (Electron recommendation).
import { type IpcMainInvokeEvent, ipcMain } from "electron";
import { isAppUrl } from "./app-files.ts";

export function handleRequest(
	channel: string,
	run: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>,
): void {
	ipcMain.handle(channel, (event, ...args) => {
		if (!isAppUrl(event.senderFrame?.url ?? "")) {
			throw new Error(`Požadavek „${channel}“ nepřišel ze stránky aplikace.`);
		}
		return run(event, ...args);
	});
}
