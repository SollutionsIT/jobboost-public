# Job Boost

A local workspace for finding jobs, preparing applications and chatting about a vacancy using your own CV. Each installation starts with an empty candidate profile and chat history.

## Run locally

Install Node.js 24 LTS and npm. Extract the archive into a new folder or clone this repository. Open a terminal in the folder containing package.json and run:

```sh
npm ci
npm start
```

Open http://127.0.0.1:4317 in your browser. On macOS you can also double-click **Start Job Boost.command**. Use **Stop everything** to shut down the service.

1. Upload your CV and fill in your own contact details under **Profile and settings**.
2. On **Jobs**, select a suggestion in **Job titles** or type any title. Separate alternatives with commas. Leave it empty to include all titles. Choose Poland or a city, job sources and salary filters in settings, then click **Find jobs**. Availability depends on each source.
3. Open **Career chat**, paste a vacancy or its description and send your first message. The local generator works without a key. To use a remote model, configure your own credentials and consent in the chat settings.
4. For autofill in your existing Chrome profile, load the included **Job Boost Chrome** folder as an unpacked extension and connect it to your local instance. Review applications before submitting.

For a new coding-assistant chat, open this folder as its workspace and ask it to start Job Boost. Each recipient should use their own installation. The local data directory contains CVs, settings and chat history after use. Share the original source archive or clean repository. Keep the local server on the loopback interface.

## Verification

Run `npm test` with Google Chrome installed.

Third-party notices are included in public/vendor and lib/geo.
