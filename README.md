# Holocron | Adaptive competitive programming coach

Use Node 22 or newer. From the repository root run the following commands.

```powershell
cd holocron-ps1/web
npm ci
npm test
npm start
```

Open http://127.0.0.1:5173 and leave the terminal running. The launcher builds the frontend and starts the local API on port 8787. Stop both with Ctrl+C. To restart without rebuilding, run `node start.mjs` from the web directory.

Use the labeled demo to compare three successful attempts with three unsuccessful ones. A real Codeforces profile requires connectivity on first use. Saved reports are available for up to 24 hours on the same machine. Check the timestamp before interpreting results.

The test command starts both services temporarily and checks the proxy, learning engine, API and replay scenarios. It uses local fixtures for Codeforces. To check public network access separately, run `node ../api/check-handle.mjs tourist` from the web directory.
