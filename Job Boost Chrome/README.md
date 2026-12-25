# Job Boost personal Chrome

Load this folder as an unpacked extension in the Chrome profile you want Job Boost to use. Start local Job Boost, open the extension and click **Connect this profile**.

The extension can access JustJoin, LinkedIn and the local server. It reads job forms and the candidate Applications page only for Job Boost commands. It does not read cookies, saved passwords, browser history or other tabs. Other websites require an explicit active-tab gesture. No Next/Submit automation exists.

Disconnect in the popup to stop local polling. Stop everything in Job Boost closes its created tabs and leaves your browser open. Managed tab identifiers use session-only storage to avoid treating unrelated tabs as owned after a Chrome restart.

## Updating the extension
After project updates, open chrome://extensions in the same profile and press Reload on Job Boost. If loaded from the ZIP, replace the unpacked files first. Reconnect the extension after restarting the local service. Version 1.0.1 handles JustJoin text email fields, the employer message switch and 1-click Apply via Edit; it never presses the final Apply button. External employer pages still require explicit Allow selected application tab permission.

Version 1.0.2: Allow tab and fill now grants only temporary activeTab access and immediately retries the selected Job Boost application. No permanent external host permissions are added. The tomHRM CV adapter is restricted to P&P Solutions (Izut8s tenant), uses the existing CV-only uploader, waits for success and never clicks Aplikuj teraz. Other custom file widgets may need manual attachment.
